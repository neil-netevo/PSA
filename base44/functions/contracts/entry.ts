// Contracts: the standard Managed Services Agreement template, filling a template for a client,
// signing links, and emailing a contract for signature.
//
// actions: seed_standard | render | link | send | unlock
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { companyFor, companyFrom } from '../../shared/company.ts';
import { publicBase } from '../../shared/campaign.ts';
import { fillContract, newSignToken, STANDARD_TEMPLATE_HTML, STANDARD_TEMPLATE_NAME } from '../../shared/contractDoc.ts';

const STAFF = ['admin', 'manager', 'sales', 'technician'];
const MANAGERS = ['admin', 'manager'];
const esc = (s: any) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const clientName = (c: any) => c?.company_name || [c?.first_name, c?.last_name].filter(Boolean).join(' ') || '';

Deno.serve(async (req) => {
  const b = createClientFromRequest(req);
  const user = await b.auth.me().catch(() => null);
  if (!user || !STAFF.includes(user.role)) return Response.json({ error: 'Forbidden' }, { status: 403 });
  const db = b.asServiceRole.entities;
  const body = await req.json().catch(() => ({}));
  const one = async (e: string, id: string) => (id ? (await db[e].filter({ id }).catch(() => []))[0] : null) || null;
  const now = new Date().toISOString();
  const signUrl = (token: string) => `${publicBase()}/portal/contract/${token}`;
  const ensureToken = async (c: any) => {
    if (c.sign_token) return c.sign_token;
    const token = newSignToken();
    await db.Contract.update(c.id, { sign_token: token });
    return token;
  };

  try {
    // The standard agreement as a template (made once; later edits to it are kept).
    if (body.action === 'seed_standard') {
      if (!MANAGERS.includes(user.role)) return Response.json({ error: 'Only admins and managers can add templates' }, { status: 403 });
      const all = await db.ContractTemplate.list('name', 500);
      const have = all.find((t: any) => t.name === STANDARD_TEMPLATE_NAME);
      if (have && !body.reset) return Response.json({ success: true, template: have, existed: true });
      const fields = {
        name: STANDARD_TEMPLATE_NAME, is_active: true, default_billing_period: 'Monthly', default_renewal_notice_days: 30,
        description: 'Covers management (NetLock RMM), monitoring and security (ThreatDown) with the plan\'s SLA. The services and service levels fill in from the plan when a contract is made.',
        content: STANDARD_TEMPLATE_HTML,
      };
      const template = have ? { ...have, ...fields, ...(await db.ContractTemplate.update(have.id, fields)) } : await db.ContractTemplate.create(fields);
      return Response.json({ success: true, template });
    }

    // A template filled in for a client (and optionally one of their managed services).
    if (body.action === 'render') {
      const client = await one('Client', body.client_id);
      if (!client) return Response.json({ error: 'Choose the client first' }, { status: 400 });
      const t = body.template_id ? await one('ContractTemplate', body.template_id) : null;
      const html = body.content ?? t?.content ?? '';
      if (!html) return Response.json({ error: 'That template has no agreement text' }, { status: 400 });
      let svc = body.service_id ? await one('ClientService', body.service_id) : null;
      if (!svc) svc = (await db.ClientService.filter({ client_id: client.id }).catch(() => [])).find((s: any) => s.status !== 'ended' && (!body.contract?.id || s.contract_id === body.contract.id)) || null;
      const product = svc ? await one('Product', svc.product_id) : null;
      return Response.json({ success: true, html: await fillContract(b, html, { client, contract: body.contract || {}, svc, product }), service: svc ? { id: svc.id, plan_name: svc.plan_name } : null });
    }

    // The signing page link: to copy, to open on a tablet for an in-person signature, or to print.
    if (body.action === 'link') {
      const c = await one('Contract', body.contract_id);
      if (!c) return Response.json({ error: 'Contract not found' }, { status: 404 });
      if (!c.content) return Response.json({ error: 'This contract has no agreement text yet. Edit it and fill it from a template first.' }, { status: 400 });
      return Response.json({ success: true, url: signUrl(await ensureToken(c)) });
    }

    // Email the contract for signature.
    if (body.action === 'send') {
      const c = await one('Contract', body.contract_id);
      if (!c) return Response.json({ error: 'Contract not found' }, { status: 404 });
      if (!c.content) return Response.json({ error: 'This contract has no agreement text yet' }, { status: 400 });
      if (c.signature?.signed_at) return Response.json({ error: 'This contract is already signed' }, { status: 400 });
      if (['Cancelled', 'Expired'].includes(c.status)) return Response.json({ error: `This contract is ${c.status}` }, { status: 400 });
      const client = await one('Client', c.client_id);
      const to = String(body.to || client?.email || '').trim();
      if (!/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(to)) return Response.json({ error: 'Enter the email address to send it to' }, { status: 400 });
      const token = await ensureToken(c);
      const co: any = await companyFor(b);
      const url = signUrl(token);
      const first = client?.first_name || clientName(client) || 'there';
      const note = String(body.message || '').trim();
      const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#1f2937;line-height:1.5;max-width:600px">
<p>Hello ${esc(first)},</p>
${note ? `<p>${esc(note).replace(/\n/g, '<br>')}</p>` : `<p>Here is your agreement with ${esc(co.company_trading_name)} for <strong>${esc(c.title)}</strong>. Please read it and, if you're happy, sign it online. It only takes a minute.</p>`}
<p style="margin:28px 0"><a href="${url}" style="background:#2563eb;color:#fff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:bold">Read and sign the agreement</a></p>
<p style="font-size:13px;color:#6b7280">Agreement ${esc(c.contract_number)}. You can also print it from the same page. If you have any questions, reply to this email or call ${esc(co.company_phone || '')}.</p>
<p>Thank you,<br>${esc(user.full_name || co.company_trading_name)}<br>${esc(co.company_trading_name)}</p></div>`;
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${Deno.env.get('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: companyFrom(co, Deno.env.get('RESEND_FROM_EMAIL')), to: [to], reply_to: co.company_email || undefined,
          subject: `Please sign: ${c.title} (${c.contract_number})`, html,
          text: `Hello ${first},\n\n${note || `Here is your agreement with ${co.company_trading_name} for ${c.title}. Please read it and sign it online:`}\n\n${url}\n\nThank you,\n${user.full_name || co.company_trading_name}`,
        }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) return Response.json({ error: `Email not sent: ${j.message || r.status}` }, { status: 502 });
      const history = [...(c.history || []), { at: now, event: 'sent', to, by: user.email }];
      await db.Contract.update(c.id, { status: c.status === 'Active' ? 'Active' : 'Awaiting Signature', sent_at: now, sent_to: to, history });
      if (c.client_id) db.ClientCommsLog.create({ client_id: c.client_id, channel: 'Email', direction: 'Outbound', subject: `Please sign: ${c.title}`, body: `Contract ${c.contract_number} sent for signature to ${to}`, sent_at: now, sent_by: user.email, source: 'Manual', related_entity_type: 'None' }).catch(() => {});
      return Response.json({ success: true, to, url });
    }

    // Unlock a signed contract to change it: the signature is kept in signature_history and it must be signed again.
    if (body.action === 'unlock') {
      if (!MANAGERS.includes(user.role)) return Response.json({ error: 'Only admins and managers can unlock a signed contract' }, { status: 403 });
      const c = await one('Contract', body.contract_id);
      if (!c?.signature) return Response.json({ error: 'This contract is not signed' }, { status: 400 });
      await db.Contract.update(c.id, {
        signature: null, signed_date: null, status: 'Draft', sign_token: newSignToken(),
        signature_history: [...(c.signature_history || []), { ...c.signature, unlocked_at: now, unlocked_by: user.email }],
        history: [...(c.history || []), { at: now, event: 'unlocked', by: user.email }],
      });
      return Response.json({ success: true });
    }

    return Response.json({ error: 'Invalid action' }, { status: 400 });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
});

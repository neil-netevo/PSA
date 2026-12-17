// Service status board and the daily client status email (weekdays 8am, skipping bank holidays).
// Actions: check, preview, send (one subscription now), send_daily (the scheduled run).
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { Resend } from 'npm:resend@4.0.0';
import { companyFor, companyFrom } from '../../shared/company.ts';
import { checkSource, DEFAULT_SOURCES, isBankHoliday, londonDate, reportHtml, reportSubject } from '../../shared/serviceStatus.ts';

const resend = new Resend(Deno.env.get('RESEND_API_KEY'));
const STALE_MS = 10 * 60 * 1000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function sources(sr: any) {
  let all = await sr.entities.StatusSource.list('sort_order', 200);
  if (!all.length) {
    for (const d of DEFAULT_SOURCES) await sr.entities.StatusSource.create({ ...d, enabled: true, status: 'unknown' });
    all = await sr.entities.StatusSource.list('sort_order', 200);
  }
  return all;
}

/** Check every enabled source (or only stale ones) and save the results. */
async function checkAll(sr: any, force: boolean) {
  const all = await sources(sr);
  await Promise.all(all.filter((s: any) => s.enabled !== false).map(async (s: any) => {
    if (!force && s.last_checked && Date.now() - new Date(s.last_checked).getTime() < STALE_MS) return;
    const r = await checkSource(s);
    const upd = { status: r.status, summary: r.summary, issues: r.issues, last_checked: r.checked_at, last_error: r.error || null };
    await sr.entities.StatusSource.update(s.id, upd);
    Object.assign(s, upd);
  }));
  return all;
}

const pick = (all: any[], sub: any) => {
  const on = all.filter((s) => s.enabled !== false);
  const ids = sub?.source_ids || [];
  // "All services" means the standard set; briefing-only sources are sent only when a client picks them.
  return ids.length ? on.filter((s) => ids.includes(s.id)) : on.filter((s) => s.in_default_report !== false);
};

async function sendReport(sr: any, base44: any, sub: any, all: any[], opts: { daily?: boolean } = {}) {
  const list = pick(all, sub);
  const to = (sub.recipients || []).map((e: string) => String(e).trim()).filter((e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
  const now = new Date().toISOString();
  if (!to.length) { await sr.entities.StatusReportSubscription.update(sub.id, { last_result: 'Not sent: no valid email address' }); return { id: sub.id, sent: false, reason: 'no recipients' }; }
  if (!list.length) return { id: sub.id, sent: false, reason: 'no services' };
  if (opts.daily && sub.only_when_issues && !list.some((s) => s.status === 'minor' || s.status === 'major')) {
    await sr.entities.StatusReportSubscription.update(sub.id, { last_result: `Not needed ${londonDate()}: no issues` });
    return { id: sub.id, sent: false, reason: 'no issues' };
  }
  const co = await companyFor(base44);
  const subject = reportSubject(list);
  try {
    const r: any = await resend.emails.send({ from: companyFrom(co), to, subject, html: reportHtml(list, co, sub.client_name || ''), reply_to: co.company_email || undefined });
    if (r?.error) throw new Error(r.error.message || String(r.error));
    await sr.entities.StatusReportSubscription.update(sub.id, { last_sent_at: now, last_result: `Sent to ${to.length} recipient${to.length > 1 ? 's' : ''}` });
    sr.entities.ClientCommsLog.create({
      client_id: sub.client_id, channel: 'Email', direction: 'Outbound', subject, body: `Daily IT service status sent to ${to.join(', ')}`,
      sent_at: now, sent_by: 'Service status', source: 'Auto - Email', related_entity_type: 'None',
    }).catch(() => {});
    return { id: sub.id, sent: true };
  } catch (e) {
    await sr.entities.StatusReportSubscription.update(sub.id, { last_result: `Failed: ${(e as Error).message}`.slice(0, 300) });
    return { id: sub.id, sent: false, reason: (e as Error).message };
  }
}

const isManaged = (c: any) => c?.status === 'Active' && c?.client_type === 'Managed Services';
const clientLabel = (c: any) => c.company_name || [c.first_name, c.last_name].filter(Boolean).join(' ') || 'Client';
const PAUSED_NOTE = 'Paused: no longer a managed services client. Turn it back on as an add-on if they want to keep it.';

/**
 * Managed services include the status email. Called when a client is created or its type, status or
 * email changes: becoming managed turns it on (to the client's email), leaving managed pauses it.
 */
async function syncClient(sr: any, client: any, oldClient: any = null) {
  const [sub] = await sr.entities.StatusReportSubscription.filter({ client_id: client.id });
  const email = String(client.email || '').trim();
  if (isManaged(client)) {
    if (!sub) {
      if (!email) return 'managed, but no email address';
      await sr.entities.StatusReportSubscription.create({ client_id: client.id, client_name: clientLabel(client), recipients: [email], source_ids: [], enabled: true, only_when_issues: false, plan: 'included', last_result: 'Included with managed services' });
      return 'created (included)';
    }
    const upd: any = {};
    if (sub.plan !== 'included') upd.plan = 'included';
    if (sub.enabled === false && (sub.plan === 'included' || sub.last_result === PAUSED_NOTE)) upd.enabled = true;
    const oldEmail = String(oldClient?.email || '').trim();
    if (email && oldEmail && email !== oldEmail && (sub.recipients || []).length === 1 && sub.recipients[0] === oldEmail) upd.recipients = [email];
    if (Object.keys(upd).length) await sr.entities.StatusReportSubscription.update(sub.id, upd);
    return Object.keys(upd).length ? `updated ${Object.keys(upd).join(', ')}` : 'unchanged';
  }
  if (sub && sub.plan === 'included' && sub.enabled !== false) {
    await sr.entities.StatusReportSubscription.update(sub.id, { enabled: false, last_result: PAUSED_NOTE });
    return 'paused';
  }
  return 'not managed';
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const sr = base44.asServiceRole;
  const user = await base44.auth.me().catch(() => null);
  const body = await req.json().catch(() => ({}));

  // Entity trigger on Client (runs as whoever edited the client, or as the system). Only reads the
  // client's saved record and applies the managed-services rule, so it is safe for any caller.
  if (body.event?.entity_name === 'Client') {
    const changed: string[] = body.changed_fields || [];
    if (body.event.type === 'delete') return Response.json({ ok: true, ignored: 'delete' });
    if (body.event.type === 'update' && !changed.some((f) => ['client_type', 'status', 'email'].includes(f))) return Response.json({ ok: true, ignored: 'no relevant change' });
    const [client] = await sr.entities.Client.filter({ id: body.event.entity_id });
    if (!client) return Response.json({ ok: true, ignored: 'client gone' });
    return Response.json({ ok: true, result: await syncClient(sr, client, body.old_data) });
  }

  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const canSend = ['admin', 'manager'].includes(user.role);
  if (!['admin', 'manager', 'technician', 'sales'].includes(user.role)) return Response.json({ error: 'Forbidden' }, { status: 403 });

  try {
    if (body.action === 'check') {
      const all = await checkAll(sr, !!body.force);
      return Response.json({ success: true, sources: all });
    }

    if (body.action === 'preview') {
      const all = await checkAll(sr, false);
      const sub = body.subscription_id ? (await sr.entities.StatusReportSubscription.filter({ id: body.subscription_id }))[0] : { source_ids: body.source_ids || [], client_name: body.client_name || '' };
      if (!sub) return Response.json({ error: 'Subscription not found' }, { status: 404 });
      const list = pick(all, sub);
      return Response.json({ success: true, subject: reportSubject(list), html: reportHtml(list, await companyFor(base44), sub.client_name || '') });
    }

    if (!canSend) return Response.json({ error: 'Only admins and managers can send status reports' }, { status: 403 });

    // Turn the email on for every active managed client that doesn't have it yet.
    if (body.action === 'include_managed') {
      const managed = (await sr.entities.Client.filter({ status: 'Active', client_type: 'Managed Services' }, 'company_name', 2000)) as any[];
      const results = [];
      for (const c of managed) results.push({ client: clientLabel(c), result: await syncClient(sr, c) });
      return Response.json({ success: true, created: results.filter((r) => r.result.startsWith('created')).length, no_email: results.filter((r) => r.result.includes('no email')).map((r) => r.client), results });
    }

    // One client: managed → included; anyone else → add-on.
    if (body.action === 'enable_for_client') {
      const [client] = await sr.entities.Client.filter({ id: body.client_id });
      if (!client) return Response.json({ error: 'Client not found' }, { status: 404 });
      const email = String(client.email || '').trim();
      const plan = isManaged(client) ? 'included' : 'addon';
      const [sub] = await sr.entities.StatusReportSubscription.filter({ client_id: client.id });
      if (sub) {
        await sr.entities.StatusReportSubscription.update(sub.id, { enabled: true, plan, ...(sub.recipients?.length ? {} : email ? { recipients: [email] } : {}), last_result: plan === 'addon' ? 'Turned on as an add-on' : 'Included with managed services' });
      } else {
        if (!email) return Response.json({ error: 'This client has no email address. Add one, or set the recipients on the Service Status page.' }, { status: 400 });
        await sr.entities.StatusReportSubscription.create({ client_id: client.id, client_name: clientLabel(client), recipients: [email], source_ids: [], enabled: true, only_when_issues: false, plan, last_result: plan === 'addon' ? 'Turned on as an add-on' : 'Included with managed services' });
      }
      return Response.json({ success: true, plan });
    }

    if (body.action === 'send') {
      const [sub] = await sr.entities.StatusReportSubscription.filter({ id: body.subscription_id });
      if (!sub) return Response.json({ error: 'Subscription not found' }, { status: 404 });
      const all = await checkAll(sr, false);
      const r = await sendReport(sr, base44, sub, all);
      return Response.json({ success: r.sent, ...r, error: r.sent ? undefined : r.reason });
    }

    if (body.action === 'send_daily') {
      if (!body.force && await isBankHoliday()) return Response.json({ success: true, skipped: 'bank holiday' });
      const all = await checkAll(sr, true);
      const subs = (await sr.entities.StatusReportSubscription.filter({ enabled: true })) as any[];
      const today = londonDate();
      const results = [];
      for (const sub of subs) {
        if (!body.force && sub.last_sent_at && londonDate(new Date(sub.last_sent_at)) === today) { results.push({ id: sub.id, sent: false, reason: 'already sent today' }); continue; }
        results.push(await sendReport(sr, base44, sub, all, { daily: true }));
        await sleep(600); // Resend allows 2 requests a second
      }
      console.log(`[serviceStatus] daily: ${results.filter((r) => r.sent).length}/${subs.length} sent`);
      return Response.json({ success: true, results });
    }

    return Response.json({ error: 'Invalid action' }, { status: 400 });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
});

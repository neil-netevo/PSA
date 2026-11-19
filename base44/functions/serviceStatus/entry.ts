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
  return ids.length ? on.filter((s) => ids.includes(s.id)) : on;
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

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const sr = base44.asServiceRole;
  const user = await base44.auth.me().catch(() => null);
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const body = await req.json().catch(() => ({}));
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

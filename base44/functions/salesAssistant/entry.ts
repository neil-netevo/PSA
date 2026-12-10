// AI sales assistant (Spec 7). Scheduled jobs (workflows "Sales Assistant - ..."):
//   daily            06:30  daily rules, read any replies not read yet, build today's call list and briefs on call days
//   morning_summary  07:00  short email to Neil
//   call_list_email  07:30  printable call list on call days
// Staff actions: Replies to approve (send / discard), opening lines, the call list and its outcomes,
// settings, Claude usage, starter templates. Nothing reaches a prospect without a person pressing Send.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import {
  approveOpeningLine, buildCallList, callListHtml, dailyRules, discardDraft, discardOpeningLine, isCallDay, leadOpeningInput, loadAssistant,
  loadStarterTemplates, morningSummary, openingLine, openingLinesToApprove, OUTCOMES, recordOutcome, repliesToApprove, saveAssistant,
  sendApprovedReply, sendVoicemailEmail, summaryRecipients, templatePerformance, triageReply, unclassifiedReplies, weeklyLearning, writeBriefs,
  DEFAULT_ASSISTANT,
} from '../../shared/salesAssistant.ts';
import { aiConfigured, monthSpend } from '../../shared/aiClient.ts';
import { STARTER_EMAILS } from '../../shared/salesContent.ts';
import { NETEVO_SIGNATURE_HTML } from '../../shared/emailSignature.ts';
import { ukDay } from '../../shared/sendTimes.ts';

const SALES = ['admin', 'manager', 'sales'];
const ok = (x: any = {}) => Response.json({ success: true, ...x });
const fail = (error: string, status = 400) => Response.json({ success: false, error }, { status });
const appUrl = () => (Deno.env.get('APP_URL') || '').replace(/\/$/, '');
const DAY = 86400_000;

/** Read replies that haven't been read yet (last 7 days), e.g. after Claude was unavailable. */
async function triageWaiting(db: any, ai: any) {
  const since = new Date(Date.now() - 7 * DAY).toISOString();
  const rows = await db.CampaignReply.filter({ status: 'matched', received_at: { $gte: since } }, '-received_at', 500).catch(() => []);
  let n = 0;
  for (const r of rows) {
    if (r.triaged_at || r.kind !== 'reply') continue;
    await triageReply(db, r.id, ai).catch((e) => console.error('triage', r.id, (e as Error).message));
    n++;
  }
  return n;
}

async function pool<T, R>(items: T[], size: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } }));
  return out;
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const sr = base44.asServiceRole;
  const db = sr.entities;
  const body = await req.json().catch(() => ({}));
  const user = await base44.auth.me().catch(() => null);
  const { action } = body;
  const sendMail = (p: any) => sr.integrations.Core.SendEmail(p);

  try {
    // ── Scheduled ──
    if (['daily', 'morning_summary', 'call_list_email'].includes(action)) {
      if (user && user.role !== 'admin') return fail('Forbidden', 403);
      const settings = await loadAssistant(db);
      const ai = { settings };
      const now = new Date();
      if (action === 'daily') {
        const rules = await dailyRules(db, now);
        const triaged = aiConfigured() ? await triageWaiting(db, ai) : 0;
        let calls: any = null;
        if (isCallDay(settings, now)) {
          const r = await buildCallList(db, { settings, now });
          calls = { built: r.built, count: r.items.length, ...(await writeBriefs(db, r.date, ai)) };
        }
        return ok({ rules, triaged, calls });
      }
      const to = await summaryRecipients(db, settings);
      if (action === 'morning_summary') {
        const s = await morningSummary(db, now, appUrl());
        for (const e of to) await sendMail({ to: e, subject: s.subject, body: s.html, from_name: 'Netevo PSA' }).catch((err: any) => console.error('summary email', e, err?.message));
        return ok({ sent_to: to, counts: s.counts });
      }
      if (!isCallDay(settings, now)) return ok({ skipped: 'not a call-block day' });
      const r = await buildCallList(db, { settings, now });
      await writeBriefs(db, r.date, ai);
      const items = await db.CallListItem.filter({ date: r.date }, 'position', 200);
      if (!items.length) return ok({ skipped: 'no calls today' });
      for (const e of to) await sendMail({ to: e, subject: `Call list for ${r.date}: ${items.length} call${items.length === 1 ? '' : 's'}`, body: callListHtml(items, r.date, appUrl()), from_name: 'Netevo PSA' }).catch(() => {});
      return ok({ sent_to: to, calls: items.length });
    }

    if (!user) return fail('Unauthorized', 401);
    if (!SALES.includes(user.role)) return fail('Forbidden', 403);
    const manager = ['admin', 'manager'].includes(user.role);
    const settings = await loadAssistant(db);
    const ai = { settings };
    const sender = { by: user.email, send: sendMail, signatureHtml: NETEVO_SIGNATURE_HTML, fromName: user.full_name || undefined, replyTo: user.email };

    // ── Settings and usage ──
    if (action === 'settings') return ok({ settings, defaults: DEFAULT_ASSISTANT, ai_configured: aiConfigured(), spend: await monthSpend(db) });
    if (action === 'save_settings') {
      if (!manager) return fail('Only admins and managers can change these settings', 403);
      return ok({ settings: await saveAssistant(db, body.settings || {}) });
    }
    if (action === 'usage') {
      const logs = await db.AIUsageLog.list('-at', Math.min(Number(body.limit) || 50, 500));
      return ok({ spend: await monthSpend(db), cap_gbp: settings.monthly_cap_gbp, logs: logs.map((l: any) => (body.full ? l : { ...l, prompt: undefined, response: undefined })) });
    }
    if (action === 'usage_log') {
      const [l] = body.id ? await db.AIUsageLog.filter({ id: String(body.id) }) : [];
      return l ? ok({ log: l }) : fail('Not found', 404);
    }

    // ── Replies to approve and opening lines ──
    if (action === 'approvals') {
      return ok({ replies: await repliesToApprove(db), opening_lines: await openingLinesToApprove(db), unclassified: (await unclassifiedReplies(db)).map(({ text, ...r }: any) => r) });
    }
    if (action === 'send_reply') return ok(await sendApprovedReply(db, String(body.reply_id || ''), { ...sender, text: body.text }));
    if (action === 'discard_reply') { await discardDraft(db, String(body.reply_id || ''), user.email); return ok(); }
    if (action === 'mark_read') { await db.CampaignReply.update(String(body.reply_id || ''), { reviewed_at: new Date().toISOString(), handled_by: user.email }); return ok(); }
    if (action === 'retriage') {
      const id = String(body.reply_id || '');
      const [r] = id ? await db.CampaignReply.filter({ id }) : [];
      if (!r) return fail('Reply not found', 404);
      if (r.draft_status === 'sent') return fail('A reply has already been sent');
      await db.CampaignReply.update(id, { triaged_at: null, draft_status: null, draft_reply: null });
      return ok(await triageReply(db, id, ai));
    }
    if (action === 'approve_line') { await approveOpeningLine(db, String(body.client_id || ''), String(body.line || ''), user.email); return ok(); }
    if (action === 'discard_line') { await discardOpeningLine(db, String(body.client_id || '')); return ok(); }

    // Lead Finder approval screen: a suggested opening line per company (kept on the row so it's only asked once per trigger).
    if (action === 'opening_lines') {
      const ids = (body.ids || []).map(String).filter(Boolean).slice(0, 100);
      const rows = ids.length ? await db.LeadFinderCompany.filter({ id: { $in: ids } }) : [];
      const res = await pool(rows, 5, async (r: any) => {
        const input = leadOpeningInput(r);
        if (r.opening_line_trigger === input.trigger && r.opening_line_suggestion != null) return [r.id, { line: r.opening_line_suggestion, status: r.opening_line_suggestion ? 'ok' : 'empty' }];
        const o = await openingLine(db, input, ai, { related_id: r.id });
        if (o.status === 'ok' || o.status === 'empty' || o.status === 'rejected') await db.LeadFinderCompany.update(r.id, { opening_line_suggestion: o.line, opening_line_trigger: input.trigger }).catch(() => {});
        return [r.id, { line: o.line, status: o.status, reason: o.reason }];
      });
      return ok({ lines: Object.fromEntries(res as any) });
    }

    // ── Call list ──
    if (action === 'call_list') {
      const date = /^\d{4}-\d{2}-\d{2}$/.test(String(body.date || '')) ? String(body.date) : ukDay(new Date());
      const items = await db.CallListItem.filter({ date }, 'position', 200);
      return ok({ date, items, call_day: isCallDay(settings, new Date(`${date}T12:00:00Z`)), call_days: settings.call_days, cap: settings.call_cap });
    }
    if (action === 'build_call_list') {
      const r = await buildCallList(db, { settings, force: !!body.force });
      const b = await writeBriefs(db, r.date, ai);
      return ok({ ...r, items: await db.CallListItem.filter({ date: r.date }, 'position', 200), briefs: b.briefs });
    }
    if (action === 'outcome') {
      if (!(OUTCOMES as readonly string[]).includes(body.outcome)) return fail('Choose an outcome');
      return ok(await recordOutcome(db, String(body.item_id || ''), body.outcome, { by: user.email, date: body.date, meeting_at: body.meeting_at, note: body.note, lost_reason: body.lost_reason, settings }));
    }
    if (action === 'send_voicemail_email') return ok(await sendVoicemailEmail(db, String(body.item_id || ''), { ...sender, text: body.text, subject: body.subject }));

    // ── Content and learning ──
    if (action === 'load_starter') {
      if (!manager) return fail('Only admins and managers can add templates', 403);
      return ok(await loadStarterTemplates(db, STARTER_EMAILS));
    }
    if (action === 'template_performance') return ok({ rows: await templatePerformance(db) });
    if (action === 'learning') return ok(await weeklyLearning(db, ai));

    return fail('Invalid action');
  } catch (e) {
    return fail((e as Error).message, 500);
  }
});

// Email sequences: edit, enrol (one client, an audience, or by tag), run due steps every 5 minutes,
// pause / resume / stop, the manual "Replied" button, matching unmatched replies, and results.
// Also the Client and CampaignEvent triggers (workflows "Sequences - Client Changes" and
// "Sequences - Engagement Alerts"). Emails only ever go through sendCampaignEmail's queue.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { resolveAudience } from '../../shared/campaign.ts';
import { planEmail } from '../../shared/sendTimes.ts';
import {
  enrolBlock, enrolClient, engagementAlert, liveEnrollments, normaliseSequence, onClientChangeForSequences, recordReply,
  runDue, sequenceResults, stopEnrollments,
} from '../../shared/sequences.ts';
import { loadAssistant, triageReply } from '../../shared/salesAssistant.ts';
import { aiConfigured } from '../../shared/aiClient.ts';

const SALES = ['admin', 'manager', 'sales'];
const appUrl = () => (Deno.env.get('APP_URL') || '').replace(/\/$/, '');

Deno.serve(async (req) => {
  // A missing id must find nothing (filter({ id: undefined }) would match every record).
  const byId = async (e: any, id: any): Promise<any[]> => (id ? await e.filter({ id: String(id) }) : []);
  const base44 = createClientFromRequest(req);
  const sr = base44.asServiceRole;
  const db = sr.entities;
  const body = await req.json().catch(() => ({}));
  const user = await base44.auth.me().catch(() => null);
  const notify = async (emails: string[], title: string, message: string, link: string) => {
    for (const e of [...new Set(emails.filter(Boolean))]) await db.Notification.create({ user_email: e, type: 'general', title, message: message.slice(0, 600), link, is_read: false }).catch(() => {});
  };
  const ok = (x: any = {}) => Response.json({ success: true, ...x });
  const fail = (error: string, status = 400) => Response.json({ success: false, error }, { status });

  // ── Triggers (they only act on the saved records, so they're safe for any caller) ──
  if (body?.event?.entity_name === 'Client') {
    const r = await onClientChangeForSequences(db, body, user?.email || 'system');
    if (r.refused?.length) {
      const [c] = await db.Client.filter({ id: body.event.entity_id });
      const to = user?.email ? [user.email] : (await db.User.list('-created_date', 200)).filter((u: any) => !u.disabled && ['admin', 'manager'].includes(u.role)).map((u: any) => u.email);
      for (const x of r.refused) await notify(to, `Not enrolled in "${x.sequence}"`, `${c?.company_name || 'The client'} was tagged for the sequence but wasn't enrolled: ${x.error}`, `/clients/${body.event.entity_id}`);
    }
    return ok(r);
  }
  if (body?.event?.entity_name === 'CampaignEvent') {
    if (body.event.type !== 'create') return ok({ skipped: true });
    return ok(await engagementAlert(db, body.event.entity_id));
  }

  const { action } = body;

  // ── Scheduled run (workflow "Sequences - Run Due Steps", every 5 minutes) ──
  if (action === 'run') {
    if (user && user.role !== 'admin') return fail('Forbidden', 403);
    const results = await runDue(db, {
      plan: async (client, templateId) => (await planEmail(sr, [client], 'now', undefined, { marketing: true, template_id: templateId })).slots[0]?.at || new Date().toISOString(),
      templateOk: async (t) => {
        if (!t.post_id) return null;
        const [p] = await db.Post.filter({ id: t.post_id }).catch(() => []);
        return p && ['approved', 'sent'].includes(p.status) ? null : 'its post has not been approved';
      },
    });
    return ok({ processed: results.length, results });
  }

  if (!user) return fail('Unauthorized', 401);
  if (!SALES.includes(user.role) && !(user.role === 'technician' && ['enrollments', 'results', 'list'].includes(action))) return fail('Forbidden', 403);

  try {
    if (action === 'list') {
      const seqs = await db.Sequence.list('-created_date', 500);
      const enr = await db.SequenceEnrollment.list('-created_date', 20000);
      return ok({ sequences: seqs.map((s: any) => {
        const mine = enr.filter((e: any) => e.sequence_id === s.id);
        return { ...s, counts: { enrolled: mine.length, active: mine.filter((e: any) => e.status === 'Active').length, paused: mine.filter((e: any) => e.status === 'Paused').length,
          completed: mine.filter((e: any) => e.status === 'Completed').length, stopped: mine.filter((e: any) => e.status === 'Stopped').length } };
      }) });
    }

    if (action === 'save') {
      const data = normaliseSequence(body.sequence);
      // Only approved marketing templates.
      const ids = data.steps.filter((s) => s.kind === 'email').map((s) => s.template_id!);
      const tmpl = ids.length ? await db.CampaignTemplate.filter({ id: { $in: ids } }) : [];
      for (const s of data.steps) {
        if (s.kind !== 'email') continue;
        const t = tmpl.find((x: any) => x.id === s.template_id);
        if (!t) return fail('A step\'s email template no longer exists');
        if (t.is_marketing !== true) return fail(`"${t.name}" is not a marketing template. Sequence emails must be marketing templates (they carry the unsubscribe link).`);
        if (t.post_id) {
          const [p] = await db.Post.filter({ id: t.post_id }).catch(() => []);
          if (!p || !['approved', 'sent'].includes(p.status)) return fail(`"${t.name}" belongs to a post that hasn't been approved yet`);
        }
        s.template_name = t.name;
      }
      if (data.enrol_tag) {
        const same = (await db.Sequence.filter({ enrol_tag: data.enrol_tag })).find((x: any) => x.id !== body.sequence?.id);
        if (same) return fail(`The tag ${data.enrol_tag} already enrols into "${same.name}"`);
      }
      const saved = body.sequence?.id ? { id: body.sequence.id, ...(await db.Sequence.update(body.sequence.id, data)) } : await db.Sequence.create({ ...data, task_assignee: data.task_assignee || user.email });
      return ok({ sequence: saved });
    }

    if (action === 'delete') {
      if (!['admin', 'manager'].includes(user.role)) return fail('Forbidden', 403);
      const live = (await db.SequenceEnrollment.filter({ sequence_id: body.sequence_id })).filter((e: any) => ['Active', 'Paused'].includes(e.status));
      if (live.length) return fail(`${live.length} client${live.length === 1 ? ' is' : 's are'} still in this sequence. Stop them or switch the sequence off instead.`);
      await db.Sequence.delete(body.sequence_id);
      return ok();
    }

    if (action === 'enrol') {
      const [seq] = await byId(db.Sequence, body.sequence_id);
      const [client] = await byId(db.Client, body.client_id);
      if (!seq || !client) return fail('Sequence or client not found', 404);
      const r = await enrolClient(db, seq, client, { via: 'manual', by: user.email });
      return r.ok ? ok({ enrollment: r.enrollment }) : fail(r.error!);
    }

    // Enrol everyone in an audience who can be enrolled; dry_run shows how many would be, and why not.
    if (action === 'enrol_audience') {
      const [seq] = await byId(db.Sequence, body.sequence_id);
      const [aud] = await byId(db.Audience, body.audience_id);
      if (!seq || !aud) return fail('Sequence or audience not found', 404);
      if (!seq.is_active) return fail('Switch the sequence on first');
      const members = await resolveAudience(sr, aud.rules || {});
      const ids = members.map((m: any) => m.id);
      const clients: any[] = [], live: any[] = [];
      for (let i = 0; i < ids.length; i += 500) {
        clients.push(...await db.Client.filter({ id: { $in: ids.slice(i, i + 500) } }, '-created_date', 500));
        live.push(...(await db.SequenceEnrollment.filter({ client_id: { $in: ids.slice(i, i + 500) }, status: { $in: ['Active', 'Paused'] } }, '-created_date', 5000)));
      }
      const skipped: Record<string, number> = {};
      const ready: any[] = [];
      const examples: any[] = [];
      for (const c of clients) {
        const why = enrolBlock(c, live.filter((e: any) => e.client_id === c.id));
        if (why) {
          // Group by the consent reason from emailConsent ("Sole trader without opt-in", "Legal form unknown" …).
          const key = why.startsWith('Already in') ? 'Already in a sequence' : why.replace(/^Can't be sent marketing email: /, '');
          skipped[key] = (skipped[key] || 0) + 1;
          if (examples.length < 30) examples.push({ id: c.id, name: c.company_name, reason: why });
        } else ready.push(c);
      }
      if (body.dry_run) return ok({ total: clients.length, ready: ready.length, skipped, examples });
      let enrolled = 0; const errors: any[] = [];
      for (const c of ready) {
        const r = await enrolClient(db, seq, c, { via: 'audience', by: user.email });
        if (r.ok) enrolled++; else errors.push({ name: c.company_name, error: r.error });
      }
      return ok({ total: clients.length, enrolled, skipped, errors });
    }

    if (action === 'pause' || action === 'resume' || action === 'stop') {
      const [e] = await byId(db.SequenceEnrollment, body.enrollment_id);
      if (!e) return fail('Enrolment not found', 404);
      if (action === 'stop') { await stopEnrollments(db, e.client_id, 'Manual', { by: user.email, only: e.id, note: body.note }); return ok(); }
      if (action === 'pause') {
        if (e.status !== 'Active') return fail('Only an active enrolment can be paused');
        // An email already on the queue stays there; the next step waits until it's resumed.
        await db.SequenceEnrollment.update(e.id, { status: 'Paused', paused_at: new Date().toISOString(), stop_note: `Paused by ${user.email}` });
        return ok();
      }
      if (e.status !== 'Paused') return fail('Only a paused enrolment can be resumed');
      const [client] = await db.Client.filter({ id: e.client_id });
      const others = (await liveEnrollments(db, e.client_id)).filter((x: any) => x.id !== e.id);
      const why = enrolBlock(client, others);
      if (why) return fail(why);
      const due = e.next_due_at && Date.parse(e.next_due_at) > Date.now() ? e.next_due_at : new Date().toISOString();
      await db.SequenceEnrollment.update(e.id, { status: 'Active', paused_at: null, stop_note: null, next_due_at: due });
      return ok();
    }

    // The manual "Replied" button (client Marketing panel, enrolment rows).
    if (action === 'replied') {
      const [client] = await byId(db.Client, body.client_id);
      if (!client) return fail('Client not found', 404);
      const r = await recordReply(db, client, { by: user.email, kind: 'manual', now: new Date(), appUrl: appUrl() });
      return ok({ task_id: r.task.id, stopped: r.stopped, engaged: r.engaged });
    }

    // An unmatched reply: staff pick the client.
    if (action === 'match_reply') {
      const [rep] = await byId(db.CampaignReply, body.reply_id);
      const [client] = await byId(db.Client, body.client_id);
      if (!rep || !client) return fail('Reply or client not found', 404);
      if (rep.status === 'matched') return fail('Already matched');
      const [send] = await db.CampaignSend.filter({ client_id: client.id, status: 'sent' }, '-sent_at', 1).catch(() => []);
      const r = await recordReply(db, client, { by: user.email, kind: 'reply', send, from: rep.from, subject: rep.subject, text: rep.text, message_id: rep.message_id, matched_by: 'manual', appUrl: appUrl(), replyId: rep.id });
      const triage = aiConfigured() ? await triageReply(db, rep.id, { settings: await loadAssistant(db) }).catch(() => null) : null;
      return ok({ task_id: r.task.id, triage });
    }
    if (action === 'ignore_reply') {
      await db.CampaignReply.update(body.reply_id, { status: 'ignored', handled_by: user.email });
      return ok();
    }
    if (action === 'replies') {
      const rows = await db.CampaignReply.list('-received_at', 500);
      return ok({ replies: rows.map(({ text, ...r }: any) => ({ ...r, has_text: !!text })) });
    }
    if (action === 'reply') {
      const [r] = await byId(db.CampaignReply, body.reply_id);
      return r ? ok({ reply: r }) : fail('Not found', 404);
    }

    if (action === 'enrollments') {
      const q: any = {};
      if (body.sequence_id) q.sequence_id = body.sequence_id;
      if (body.client_id) q.client_id = body.client_id;
      if (!Object.keys(q).length) return fail('Say which sequence or client');
      const rows = await db.SequenceEnrollment.filter(q, '-created_date', 2000);
      const seqs = new Map((await db.Sequence.list('-created_date', 500)).map((s: any) => [s.id, s]));
      return ok({ enrollments: rows.map((e: any) => {
        const s: any = seqs.get(e.sequence_id);
        const step = s?.steps?.[e.step_index];
        return { ...e, steps_total: s?.steps?.length || 0, next_step: step ? (step.kind === 'email' ? `Email: ${step.template_name}` : `${step.task_method === 'LinkedIn' ? 'LinkedIn' : 'Call'} task: ${step.task_title}`) : null };
      }) });
    }

    if (action === 'results') {
      const [seq] = await byId(db.Sequence, body.sequence_id);
      if (!seq) return fail('Not found', 404);
      return ok({ results: await sequenceResults(db, seq) });
    }

    return fail('Invalid action');
  } catch (e) {
    return fail((e as Error).message, 500);
  }
});

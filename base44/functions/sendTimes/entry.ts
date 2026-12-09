// Best sending times: the settings, what the PSA has learned from email opens and Facebook posts,
// and the suggested time for a Facebook post.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { DAY_NAMES, DEFAULT_SEND_TIMES, emailInsights, facebookBestTime, facebookInsights, loadSendTimes, marketingTemplateIds, nextSlot, saveSendTimes, scheduledCampaignMessages, ukDay } from '../../shared/sendTimes.ts';

const STAFF = ['admin', 'manager', 'sales'];

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me().catch(() => null);
  if (!user || !STAFF.includes(user.role)) return Response.json({ error: 'Forbidden' }, { status: 403 });
  const sr = base44.asServiceRole;
  const body = await req.json().catch(() => ({}));
  try {
    if (body.action === 'get') {
      const [config, email, facebook] = await Promise.all([loadSendTimes(sr), emailInsights(sr), facebookInsights(sr)]);
      return Response.json({ config, defaults: DEFAULT_SEND_TIMES, email, facebook, can_edit: ['admin', 'manager'].includes(user.role) });
    }
    if (body.action === 'save') {
      if (!['admin', 'manager'].includes(user.role)) return Response.json({ error: 'Only admins and managers can change sending times' }, { status: 403 });
      return Response.json({ success: true, config: await saveSendTimes(sr, body.config) });
    }
    // ── Campaign calendar: what went out or is booked each day, and the next good day ──
    if (body.action === 'calendar') {
      const from = String(body.from || ''), to = String(body.to || '');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) return Response.json({ error: 'from and to are YYYY-MM-DD' }, { status: 400 });
      const cfg = await loadSendTimes(sr);
      const mk = await marketingTemplateIds(sr);
      const lo = new Date(Date.parse(from) - 86400_000).toISOString(), hi = new Date(Date.parse(to) + 2 * 86400_000).toISOString();
      const days: Record<string, any> = {};
      const day = (d: string) => (days[d] ||= { emails: [], posts: [], marketing: 0 });
      const inRange = (d: string) => d >= from && d <= to;

      // Sent (or tried) emails, by day and campaign.
      const sends = await sr.entities.CampaignSend.filter({ created_date: { $gte: lo, $lte: hi } }, '-created_date', 50000).catch(() => []);
      const byKey = new Map<string, any>();
      for (const r of sends) {
        if (['unsent'].includes(r.status) || !r.template_id) continue;
        const d = ukDay(new Date(r.sent_at || r.created_date));
        if (!inRange(d)) continue;
        const k = `${d}|${r.template_id}|sent`;
        const e = byKey.get(k) || { day: d, template_id: r.template_id, name: r.template_name || r.subject || 'Campaign', kind: 'sent', count: 0, failed: 0, marketing: mk.has(r.template_id), auto: r.trigger_type === 'auto' };
        if (r.status === 'failed') e.failed++; else e.count++;
        byKey.set(k, e);
      }
      // Booked on the send queue.
      for (const m of await scheduledCampaignMessages(sr)) {
        const d = ukDay(new Date(m.send_after));
        if (!inRange(d)) continue;
        const tid = m.payload?.template_id;
        const k = `${d}|${tid}|booked`;
        const e = byKey.get(k) || { day: d, template_id: tid, name: m.payload?._campaign?.template_name || 'Campaign', kind: 'booked', count: 0, marketing: mk.has(tid), batch_id: m.payload?.batch_id || m.id };
        e.count += m.payload?.client_ids?.length || 0;
        byKey.set(k, e);
      }
      for (const e of byKey.values()) { const d = day(e.day); d.emails.push(e); if (e.marketing) d.marketing += e.count; }

      // Facebook and LinkedIn posts, published or scheduled.
      const posts = await sr.entities.Post.filter({}, '-updated_date', 500).catch(() => []);
      const ready: any[] = [];
      for (const p of posts) {
        for (const net of ['facebook', 'linkedin']) {
          const f = p.social?.[net];
          const at = f?.status === 'scheduled' ? f.scheduled_for : f?.published_at;
          if (!at) continue;
          const d = ukDay(new Date(at));
          if (inRange(d)) day(d).posts.push({ post_id: p.id, title: p.title, network: net, status: f.status === 'scheduled' ? 'scheduled' : 'published', at });
        }
        if (p.status === 'approved' && p.template_id) ready.push({ post_id: p.id, title: p.title, template_id: p.template_id, approved_at: p.approved_at || null });
      }

      // Next good day for a newsletter: the gap after the latest marketing send or booking.
      let latest = 0;
      for (const r of sends) if (mk.has(r.template_id) && r.status !== 'failed' && r.status !== 'unsent') latest = Math.max(latest, Date.parse(r.sent_at || r.created_date));
      for (const m of await scheduledCampaignMessages(sr)) if (mk.has(m.payload?.template_id)) latest = Math.max(latest, Date.parse(m.send_after));
      if (latest < Date.now() - 62 * 86400_000) {
        const older = await sr.entities.CampaignSend.filter({ status: 'sent' }, '-sent_at', 300).catch(() => []);
        for (const r of older) if (mk.has(r.template_id)) { latest = Math.max(latest, Date.parse(r.sent_at || r.created_date)); break; }
      }
      const earliest = new Date(Math.max(Date.now() + 10 * 60_000, latest ? latest + cfg.client_gap_days * 86400_000 : 0));
      const describe = (slots: any[]) => slots.map((x: any) => `${x.days.map((d: number) => DAY_NAMES[d]).join(', ')} at ${x.time}`).join('; ');
      return Response.json({
        success: true, days, ready,
        rules: {
          gap_days: cfg.client_gap_days, daily_cap: cfg.email_daily_cap,
          business: describe(cfg.business), home: describe(cfg.home), facebook: describe(cfg.facebook),
        },
        last_newsletter: latest ? new Date(latest).toISOString() : null,
        next_business: nextSlot(cfg.business, earliest).toISOString(),
        next_home: nextSlot(cfg.home, earliest).toISOString(),
        can_edit: ['admin', 'manager'].includes(user.role),
      });
    }
    if (body.action === 'set_gap') {
      if (!['admin', 'manager'].includes(user.role)) return Response.json({ error: 'Only admins and managers can change this' }, { status: 403 });
      const cur = await loadSendTimes(sr);
      return Response.json({ success: true, config: await saveSendTimes(sr, { ...cur, client_gap_days: Number(body.gap_days) }) });
    }
    if (body.action === 'facebook_best') {
      const [post] = body.post_id ? await sr.entities.Post.filter({ id: body.post_id }) : [];
      return Response.json({ success: true, ...(await facebookBestTime(sr, post)) });
    }
    return Response.json({ error: 'Invalid action' }, { status: 400 });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
});

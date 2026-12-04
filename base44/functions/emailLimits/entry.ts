// Settings → Email Limits: the Resend plan, the reserve for ticket and invoice emails, campaign caps,
// and this month's usage counted from Resend.
//   get { refresh? } | save { limits, campaign_daily_cap }
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { campaignBudget, emailUsage, saveLimits } from '../../shared/emailLimits.ts';
import { loadSendTimes, normaliseSendTimes } from '../../shared/sendTimes.ts';

Deno.serve(async (req) => {
  const b = createClientFromRequest(req);
  const user = await b.auth.me().catch(() => null);
  if (!user || !['admin', 'manager', 'sales'].includes(user.role)) return Response.json({ error: 'Forbidden' }, { status: 403 });
  const sr = b.asServiceRole;
  const body = await req.json().catch(() => ({}));
  try {
    if (body.action === 'save') {
      if (!['admin', 'manager'].includes(user.role)) return Response.json({ error: 'Only admins and managers can change email limits' }, { status: 403 });
      await saveLimits(sr, body.limits || {});
      if (body.campaign_daily_cap !== undefined) {
        // The campaign daily cap lives with the send times (Campaigns → Timing uses it to spread send-outs).
        const cfg = normaliseSendTimes({ ...(await loadSendTimes(sr)), email_daily_cap: body.campaign_daily_cap });
        const [row] = await sr.entities.AppSetting.filter({ category: 'send_times', key: 'config' }).catch(() => []);
        if (row) await sr.entities.AppSetting.update(row.id, { value: JSON.stringify(cfg) });
        else await sr.entities.AppSetting.create({ category: 'send_times', key: 'config', value: JSON.stringify(cfg) });
      }
    }
    if (body.refresh) await emailUsage(sr, { maxAgeMs: 0 });
    const budget = await campaignBudget(sr);
    // Last 14 days, for the little chart.
    const { v } = await (async () => { const [r] = await sr.entities.AppSetting.filter({ category: 'email', key: 'usage' }).catch(() => []); try { return { v: r?.value ? JSON.parse(r.value) : null }; } catch { return { v: null }; } })();
    return Response.json({ success: true, ...budget, by_day: v?.by_day || {}, can_edit: ['admin', 'manager'].includes(user.role) });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
});

import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { companyFor, companyFrom } from '../../shared/company.ts';
import { ukParts, ukDay } from '../../shared/sendTimes.ts';
import { salesReport, salesReportHtml } from '../../shared/pipeline.ts';
import { loadAssistant, weeklyLearning } from '../../shared/salesAssistant.ts';

async function loadFinancialYearConfig(base44) {
  try {
    const settings = await base44.asServiceRole.entities.AppSetting.filter({ category: 'company' });
    const map: Record<string, any> = {};
    settings.forEach(s => { map[s.key] = s.value; });
    return {
      startMonth: parseInt(map.financial_year_start_month) || 3,
      startDay: parseInt(map.financial_year_start_day) || 1,
      endMonth: parseInt(map.financial_year_end_month) || 2,
      endDay: parseInt(map.financial_year_end_day) || 28,
    };
  } catch {
    return { startMonth: 3, startDay: 1, endMonth: 2, endDay: 28 };
  }
}

function getFinancialYearRanges(now, cfg) {
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  const d = now.getDate();
  const pastStart = (m > cfg.startMonth) || (m === cfg.startMonth && d >= cfg.startDay);
  const fyStartYear = pastStart ? y : y - 1;
  return {
    thisFY: {
      start: new Date(fyStartYear, cfg.startMonth - 1, cfg.startDay),
      end: new Date(fyStartYear + 1, cfg.endMonth - 1, cfg.endDay, 23, 59, 59),
    },
    lastFY: {
      start: new Date(fyStartYear - 1, cfg.startMonth - 1, cfg.startDay),
      end: new Date(fyStartYear, cfg.endMonth - 1, cfg.endDay, 23, 59, 59),
    },
  };
}

function getPeriodDates(value, fyConfig = { startMonth: 3, startDay: 1, endMonth: 2, endDay: 28 }) {
  const now = new Date();
  const toStr = (d) => d.toISOString().split('T')[0];
  const start = new Date();
  switch (value) {
    case '1d':       start.setDate(now.getDate() - 1); break;
    case '1w':       start.setDate(now.getDate() - 7); break;
    case '1m':       start.setMonth(now.getMonth() - 1); break;
    case 'thismonth': start.setDate(1); start.setHours(0,0,0,0); break;
    case 'quarter':  start.setMonth(Math.floor(now.getMonth() / 3) * 3); start.setDate(1); start.setHours(0,0,0,0); break;
    case '6m':       start.setMonth(now.getMonth() - 6); break;
    case '1y':       start.setFullYear(now.getFullYear() - 1); break;
    case 'lastweek': {
      const day = now.getDay();
      const thisMonday = new Date(now); thisMonday.setDate(now.getDate() - (day === 0 ? 6 : day - 1)); thisMonday.setHours(0,0,0,0);
      const lastMonday = new Date(thisMonday); lastMonday.setDate(thisMonday.getDate() - 7);
      const lastSunday = new Date(thisMonday); lastSunday.setDate(thisMonday.getDate() - 1);
      return { from: toStr(lastMonday), to: toStr(lastSunday) };
    }
    case 'lastmonth': {
      const first = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const last  = new Date(now.getFullYear(), now.getMonth(), 0);
      return { from: toStr(first), to: toStr(last) };
    }
    case 'lastyear':
      return { from: `${now.getFullYear() - 1}-01-01`, to: `${now.getFullYear() - 1}-12-31` };
    case 'this_financial_year': {
      const { thisFY } = getFinancialYearRanges(now, fyConfig);
      return { from: toStr(thisFY.start), to: toStr(thisFY.end) };
    }
    case 'last_financial_year': {
      const { lastFY } = getFinancialYearRanges(now, fyConfig);
      return { from: toStr(lastFY.start), to: toStr(lastFY.end) };
    }
    default: start.setMonth(now.getMonth() - 1);
  }
  return { from: toStr(start), to: toStr(now) };
}

let REPORT_CO: any = { company_trading_name: 'Netevo' };

async function sendEmail(to, subject, htmlBody) {
  const resendKey = Deno.env.get('RESEND_API_KEY');
  const fromEmail = Deno.env.get('RESEND_FROM_EMAIL') || 'reports@netevo.co.uk';
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: companyFrom(REPORT_CO, fromEmail), to, subject, html: htmlBody }),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Resend error: ${err}`);
  }
  return res.json();
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    REPORT_CO = await companyFor(base44);

    // When called from a scheduled automation there is no user session.
    // Allow service-role invocations (no auth header) as well as admin users.
    let user = null;
    try { user = await base44.auth.me(); } catch {}
    if (user && user.role !== 'admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    // Runs every 15 minutes; each schedule goes once a day, at or after its send time (UK).
    const today = new Date();
    const uk = ukParts(today);
    const todayStr = ukDay(today);
    const todayDay = uk.dow; // 0=Sun
    const todayDate = uk.d;
    const nowHm = `${String(uk.h).padStart(2, '0')}:${String(uk.min).padStart(2, '0')}`;
    const fyConfig = await loadFinancialYearConfig(base44);

    const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {};
    const forceId = body.force_id || null; // Run a specific schedule regardless of due date

    let schedules;
    if (forceId) {
      schedules = await base44.asServiceRole.entities.ReportSchedule.filter({ id: forceId });
    } else {
      schedules = await base44.asServiceRole.entities.ReportSchedule.filter({ is_active: true });
    }

    const results = [];

    for (const schedule of schedules) {
      // Skip due-date check when forcing a specific schedule
      if (!forceId) {
        let isDue = false;
        if (schedule.frequency === 'daily') {
          isDue = true;
        } else if (schedule.frequency === 'weekly') {
          isDue = todayDay === (schedule.day_of_week ?? 1);
        } else if (schedule.frequency === 'monthly') {
          isDue = todayDate === (schedule.day_of_month ?? 1);
        }
        if (!isDue || schedule.last_run_date === todayStr) continue;
        if (nowHm < (/^\d\d:\d\d$/.test(schedule.send_time || '') ? schedule.send_time : '08:00')) continue;
      }

      try {
        let subject = '';
        let body = '';
        let reportLabel = '';
        let fullHtml = '';

        if (schedule.report_type === 'managed_client') {
          reportLabel = 'Managed Client Executive Report';
          let clientName = schedule.client_id || 'All Clients';
          if (schedule.client_id) {
            try {
              const clients = await base44.asServiceRole.entities.Client.filter({ id: schedule.client_id });
              if (clients[0]) clientName = clients[0].company_name;
            } catch {}
          }
          const period = schedule.report_period || 'lastmonth';
          const { from: dateFrom, to: dateTo } = getPeriodDates(period, fyConfig);
          subject = `${reportLabel} — ${clientName} — ${todayStr}`;
          body = `Your scheduled Managed Client Executive Report for <strong>${clientName}</strong> is due today.<br><br><strong>Period:</strong> ${dateFrom} → ${dateTo}<br><br>Please log in to the portal, navigate to Reports → Managed Client Report, select the client, set the period, and generate the report.`;
        } else if (schedule.report_type === 'aged_debtors') {
          reportLabel = 'Aged Debtors Report';
          subject = `${reportLabel} — ${todayStr}`;
          body = `Your scheduled Aged Debtors Report is ready for review (${todayStr}).<br><br>Please log in to the portal to view the current outstanding balances.`;
        } else if (schedule.report_type === 'sales_weekly') {
          reportLabel = 'Sales weekly';
          const r = await salesReport(base44.asServiceRole.entities, today);
          subject = `Sales weekly — ${todayStr} — won ${r.month_to_date.won} this month`;
          // Spec 7: Claude's "what's working" paragraph (numbers only from the data; plain rules if Claude is unavailable or capped).
          const learning = await weeklyLearning(base44.asServiceRole.entities, { settings: await loadAssistant(base44.asServiceRole.entities) }).catch(() => null);
          fullHtml = salesReportHtml(r, (Deno.env.get('APP_URL') || '').replace(/\/$/, ''), learning?.paragraph || '');
        } else if (schedule.report_type === 'security_backup') {
          reportLabel = 'Security & Backup Report';
          subject = `${reportLabel} — ${todayStr}`;
          body = `Your scheduled Security & Backup Report is due today (${todayStr}).<br><br>Please log in to the portal to review Acronis and ThreatDown statuses.`;
        }

        // Send emails via Resend (supports external addresses)
        const emails = schedule.send_to_emails || [];
        for (const email of emails) {
          await sendEmail(email, subject, fullHtml || `<p>${body}</p>`);
        }

        // In-app notification (only when a user session is present)
        if (schedule.notify_in_app !== false && user?.email) {
          await base44.asServiceRole.entities.Notification.create({
            title: `Scheduled Report: ${reportLabel}`,
            message: `${schedule.name} is ready — ${todayStr}`,
            type: 'scheduled_report',
            link: '/reports',
            user_email: user.email,
          });
        }

        // Create CRM follow-up task if enabled on the schedule
        if (schedule.create_crm_task && schedule.client_id) {
          const followUpDate = new Date(today);
          followUpDate.setDate(followUpDate.getDate() + 3); // 3 days after report to allow review
          await base44.asServiceRole.entities.CRMTask.create({
            client_id: schedule.client_id,
            title: `Discuss ${reportLabel} — ${subject.split(' — ')[1] || 'Client'}`,
            task_type: 'Review',
            contact_method: 'Phone Call',
            status: 'Pending',
            priority: 'Medium',
            due_date: followUpDate.toISOString().split('T')[0],
            notes: `Follow up on the ${reportLabel} sent on ${todayStr}.\n\nReport: ${schedule.name}\nPeriod: ${schedule.report_period || 'lastmonth'}\n\nDiscuss key findings, outstanding issues, and next steps with the client.\n\n[report_schedule_id:${schedule.id}]`,
            auto_triggered: true,
          });
        }

        // Update last run
        const nextRun = calcNextRun(schedule, today);
        await base44.asServiceRole.entities.ReportSchedule.update(schedule.id, {
          last_run_date: todayStr,
          next_run_date: nextRun,
          last_run_status: 'success',
          last_run_error: null,
        });

        results.push({ id: schedule.id, name: schedule.name, status: 'sent' });
      } catch (err) {
        await base44.asServiceRole.entities.ReportSchedule.update(schedule.id, {
          last_run_date: todayStr,
          last_run_status: 'failed',
          last_run_error: err.message,
        });
        results.push({ id: schedule.id, name: schedule.name, status: 'failed', error: err.message });
      }
    }

    return Response.json({ processed: results.length, results });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});

function calcNextRun(schedule, fromDate) {
  const d = new Date(fromDate);
  if (schedule.frequency === 'daily') {
    d.setDate(d.getDate() + 1);
  } else if (schedule.frequency === 'weekly') {
    const target = schedule.day_of_week ?? 1;
    const diff = ((target - d.getDay()) + 7) % 7 || 7;
    d.setDate(d.getDate() + diff);
  } else if (schedule.frequency === 'monthly') {
    d.setMonth(d.getMonth() + 1);
    d.setDate(schedule.day_of_month ?? 1);
  }
  return d.toISOString().split('T')[0];
}
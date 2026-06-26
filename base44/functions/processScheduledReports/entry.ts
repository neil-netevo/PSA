import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user || user.role !== 'admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const today = new Date();
    const todayStr = today.toISOString().split('T')[0];
    const todayDay = today.getDay(); // 0=Sun
    const todayDate = today.getDate();

    const schedules = await base44.asServiceRole.entities.ReportSchedule.filter({ is_active: true });

    const results = [];

    for (const schedule of schedules) {
      // Check if due today
      let isDue = false;
      if (schedule.frequency === 'daily') {
        isDue = true;
      } else if (schedule.frequency === 'weekly') {
        isDue = todayDay === (schedule.day_of_week ?? 1);
      } else if (schedule.frequency === 'monthly') {
        isDue = todayDate === (schedule.day_of_month ?? 1);
      }

      // Skip if already ran today
      if (!isDue || schedule.last_run_date === todayStr) {
        continue;
      }

      try {
        let subject = '';
        let body = '';
        let reportLabel = '';

        if (schedule.report_type === 'managed_client') {
          reportLabel = 'Managed Client Executive Report';
          let clientName = schedule.client_id || 'All Clients';
          // Try to get client name
          if (schedule.client_id) {
            try {
              const clients = await base44.asServiceRole.entities.Client.filter({ id: schedule.client_id });
              if (clients[0]) clientName = clients[0].company_name;
            } catch {}
          }
          subject = `${reportLabel} — ${clientName} — ${todayStr}`;
          body = `Your scheduled Managed Client Executive Report for <strong>${clientName}</strong> is due today (${todayStr}).<br><br>Please log in to the portal to view and generate the full report.`;
        } else if (schedule.report_type === 'aged_debtors') {
          reportLabel = 'Aged Debtors Report';
          subject = `${reportLabel} — ${todayStr}`;
          body = `Your scheduled Aged Debtors Report is ready for review (${todayStr}).<br><br>Please log in to the portal to view the current outstanding balances.`;
        } else if (schedule.report_type === 'security_backup') {
          reportLabel = 'Security & Backup Report';
          subject = `${reportLabel} — ${todayStr}`;
          body = `Your scheduled Security & Backup Report is due today (${todayStr}).<br><br>Please log in to the portal to review Acronis and Webroot statuses.`;
        }

        // Send emails
        const emails = schedule.send_to_emails || [];
        for (const email of emails) {
          await base44.asServiceRole.integrations.Core.SendEmail({
            to: email,
            subject,
            body: `<p>${body}</p><p style="margin-top:16px;"><a href="${Deno.env.get('BASE44_APP_URL') || ''}/reports" style="background:#3b82f6;color:#fff;padding:10px 20px;border-radius:6px;text-decoration:none;">Open Reports</a></p>`,
          });
        }

        // In-app notification
        if (schedule.notify_in_app !== false) {
          await base44.asServiceRole.entities.Notification.create({
            title: `Scheduled Report: ${reportLabel}`,
            message: `${schedule.name} is ready — ${todayStr}`,
            type: 'scheduled_report',
            link: '/reports',
            user_email: user.email,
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
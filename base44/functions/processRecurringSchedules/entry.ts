import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  const today = new Date().toISOString().split('T')[0];

  // Get all active schedules due today or overdue
  const schedules = await base44.asServiceRole.entities.RecurringSchedule.filter({ is_active: true });
  const due = schedules.filter(s => s.next_run_date && s.next_run_date <= today);

  const results = [];

  for (const schedule of due) {
    // Check end_date
    if (schedule.end_date && today > schedule.end_date) {
      await base44.asServiceRole.entities.RecurringSchedule.update(schedule.id, { is_active: false });
      results.push({ id: schedule.id, action: 'deactivated - past end date' });
      continue;
    }

    // Fetch the template entity
    let template = null;
    if (schedule.reference_entity_type === 'Invoice') {
      template = await base44.asServiceRole.entities.Invoice.filter({ id: schedule.reference_entity_id });
      template = template[0];
    } else if (schedule.reference_entity_type === 'Ticket') {
      template = await base44.asServiceRole.entities.Ticket.filter({ id: schedule.reference_entity_id });
      template = template[0];
    }

    if (!template) {
      results.push({ id: schedule.id, action: 'skipped - template not found' });
      continue;
    }

    // Create the new entity based on template
    const { id, created_date, updated_date, created_by, invoice_number, ticket_number, ...templateData } = template;

    let createdEntity = null;

    if (schedule.reference_entity_type === 'Invoice') {
      const newInvoice = {
        ...templateData,
        invoice_date: today,
        due_date: today,
        status: 'Draft',
        amount_paid: 0,
        source_type: 'Recurring',
        source_id: schedule.id,
        is_recurring: true,
        recurring_schedule_id: schedule.id,
      };
      createdEntity = await base44.asServiceRole.entities.Invoice.create(newInvoice);
    } else if (schedule.reference_entity_type === 'Ticket') {
      const newTicket = {
        ...templateData,
        status: 'Open',
        resolved_date: null,
        sla_paused: false,
        sla_due_date: null,
        is_recurring: true,
        recurring_schedule_id: schedule.id,
      };
      createdEntity = await base44.asServiceRole.entities.Ticket.create(newTicket);
    }

    // Send email notification if configured
    if (schedule.send_notification && schedule.notify_email && createdEntity) {
      try {
        let subject, body;
        if (schedule.reference_entity_type === 'Invoice') {
          subject = `New Invoice Generated – ${schedule.name}`;
          body = `Dear Customer,\n\nA new invoice has been generated as part of your recurring schedule "${schedule.name}".\n\nInvoice Date: ${today}\nAmount: £${(createdEntity.total || 0).toFixed(2)}\n\nPlease contact us if you have any questions.\n\nKind regards,\nClickIT Group`;
        } else {
          subject = `Recurring Job Scheduled – ${schedule.name}`;
          body = `Dear Customer,\n\nA recurring job has been scheduled for today as part of "${schedule.name}".\n\nJob Title: ${createdEntity.title || schedule.name}\nDate: ${today}\n\nOur team will be in touch shortly. Please contact us if you have any questions.\n\nKind regards,\nClickIT Group`;
        }
        await base44.asServiceRole.integrations.Core.SendEmail({
          to: schedule.notify_email,
          subject,
          body,
        });
      } catch (emailErr) {
        console.error('Failed to send notification email:', emailErr.message);
      }
    }

    // Calculate next run date
    const nextRun = calcNextRunDate(today, schedule);

    await base44.asServiceRole.entities.RecurringSchedule.update(schedule.id, {
      last_run_date: today,
      next_run_date: nextRun,
    });

    results.push({ id: schedule.id, name: schedule.name, action: 'created', next_run_date: nextRun });
  }

  return Response.json({ processed: results.length, results });
});

function calcNextRunDate(fromDate, schedule) {
  const interval = schedule.interval || 1;
  const d = new Date(fromDate);

  switch (schedule.frequency) {
    case 'Daily':
      d.setDate(d.getDate() + interval);
      break;
    case 'Weekly':
      d.setDate(d.getDate() + (7 * interval));
      break;
    case 'Monthly':
      d.setMonth(d.getMonth() + interval);
      if (schedule.day_of_month) d.setDate(schedule.day_of_month);
      break;
    case 'Annually':
      d.setFullYear(d.getFullYear() + interval);
      break;
    default:
      d.setMonth(d.getMonth() + 1);
  }

  return d.toISOString().split('T')[0];
}
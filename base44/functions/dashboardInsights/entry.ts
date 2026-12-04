import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { apiGet, apiGetAll, toArray } from '../../shared/netlockApi.ts';
import { backupProblem, readBackupStatus } from '../../shared/backupStatus.ts';
import { invoiceOutstanding, isDraftStatus, isVoidInvoice } from '../../shared/invoiceStatus.ts';

// Main dashboard: what needs attention today, headline figures and the daily task list.
//
//   { action: "overview" }             warnings, KPIs, system status (fast, no AI)
//   { action: "generate_tasks" }       builds today's task list (AI-ranked when AI is set up,
//                                      rule-ranked otherwise), saves it for everyone
//   { action: "get_tasks" }            the saved task list
//
// The "Daily Task List" workflow calls generate_tasks at 07:15 on weekdays.

const DONE = ['Resolved', 'Closed', 'Cancelled', 'Collected', 'Completed'];
const WAITING = ['Waiting on Client', 'On Hold', 'Awaiting Parts'];
const SEV_RANK: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 };
const env = (k: string) => (Deno.env.get(k) || '').trim();
const TASKS_KEY = 'daily_task_list';

type Item = {
  id: string; kind: string; severity: 'critical' | 'high' | 'medium' | 'low'; title: string; detail?: string;
  client?: string; client_id?: string; managed?: boolean; link?: string; count?: number; group: string;
};

const day = 86400000;
const ageDays = (d?: string) => (d ? (Date.now() - new Date(d).getTime()) / day : 0);
const gbp = (n: number) => `£${n.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const todayStr = () => new Date().toISOString().slice(0, 10);
const monthKey = (d: string) => String(d || '').slice(0, 7);

async function list(b: any, entity: string, sort = '-created_date', limit = 5000) {
  try { return await b.asServiceRole.entities[entity].list(sort, limit); } catch { return []; }
}

async function netlockSnapshot() {
  if (!env('NETLOCK_RMM_URL') || !env('NETLOCK_RMM_API_TOKEN')) return { configured: false };
  try {
    const since = new Date(Date.now() - 7 * day).toISOString();
    const [devices, compliance, summary, events] = await Promise.all([
      apiGetAll('/v1/devices'),
      apiGet('/v1/patch-compliance').catch(() => null),
      apiGet('/v1/events/summary').catch(() => null),
      apiGet(`/v1/events?read=false&hidden=false&pageSize=50&since=${encodeURIComponent(since)}`).then(toArray).catch(() => []),
    ]);
    return { configured: true, ok: true, devices, compliance, summary: toArray(summary), events };
  } catch (e) {
    return { configured: true, ok: false, error: (e as Error).message };
  }
}

async function collect(b: any) {
  const [tickets, clients, invoices, contracts, crm, parts, mb, acronis, alertFired, settings] = await Promise.all([
    list(b, 'Ticket'), list(b, 'Client', 'company_name'), list(b, 'Invoice', '-invoice_date'), list(b, 'Contract'),
    list(b, 'CRMTask', '-due_date'), list(b, 'PartsOrder'), list(b, 'MalwarebytesClient'), list(b, 'AcronisClient'),
    b.asServiceRole.entities.NetLockAlertFired.filter({ acknowledged: false }).catch(() => []),
    b.asServiceRole.entities.AppSetting.filter({ category: 'rmm' }).catch(() => []),
  ]);
  const services = await b.asServiceRole.entities.ClientService.filter({ status: { $in: ['setting_up', 'awaiting_install'] } }, '-created_date', 200).catch(() => []);
  const [nl, backup, queued] = await Promise.all([netlockSnapshot(), readBackupStatus(),
    b.asServiceRole.entities.ScheduledMessage.filter({ status: { $in: ['pending', 'failed'] } }).catch(() => [])]);
  return { tickets, clients, invoices, contracts, crm, parts, mb, acronis, alertFired, settings, nl, backup, queued, services };
}

function analyse(d: Awaited<ReturnType<typeof collect>>) {
  const now = Date.now();
  const today = todayStr();
  const clientById: Record<string, any> = {};
  for (const c of d.clients) clientById[c.id] = c;
  const clientByTenant: Record<string, any> = {};
  for (const c of d.clients) if (c.netlock_tenant_id) clientByTenant[String(c.netlock_tenant_id)] = c;
  const isManaged = (c: any) => !!c && (c.client_type === 'Managed Services' || !!c.netlock_tenant_id);
  const cname = (id?: string) => { const c = id ? clientById[id] : null; return c ? (c.company_name || `${c.first_name || ''} ${c.last_name || ''}`.trim()) : ''; };
  const items: Item[] = [];
  const add = (i: Item) => items.push(i);

  // ── Tickets ──
  const open = d.tickets.filter((t: any) => !DONE.includes(t.status));
  for (const t of open) {
    const c = clientById[t.client_id];
    const base = { client: cname(t.client_id), client_id: t.client_id, managed: isManaged(c), link: `/tickets/${t.id}`, group: 'Tickets' };
    const label = `${t.ticket_number ? `#${t.ticket_number} ` : ''}${t.title || 'Untitled ticket'}`;
    const waiting = WAITING.includes(t.status) || t.sla_paused;
    if (t.sla_due_date && !waiting) {
      const left = (new Date(t.sla_due_date).getTime() - now) / 3600000;
      if (left < 0) add({ ...base, id: `sla-${t.id}`, kind: 'sla_breached', severity: 'critical', title: `SLA breached: ${label}`, detail: `${Math.round(-left)} h past SLA · ${t.status}` });
      else if (left < 4) add({ ...base, id: `sla-${t.id}`, kind: 'sla_due', severity: 'high', title: `SLA due in ${Math.max(1, Math.round(left))} h: ${label}`, detail: t.status });
    }
    const slaFlagged = items.some((i) => i.id === `sla-${t.id}`);
    if (slaFlagged && t.priority === 'Critical') items[items.length - 1].detail += ' · critical priority';
    else if (t.priority === 'Critical') add({ ...base, id: `crit-${t.id}`, kind: 'critical_ticket', severity: 'critical', title: `Critical ticket: ${label}`, detail: `${t.status}${t.assigned_to ? ` · ${t.assigned_to}` : ' · unassigned'}` });
    else if (!t.assigned_to && ageDays(t.created_date) > 1 / 24) add({ ...base, id: `unas-${t.id}`, kind: 'unassigned', severity: t.priority === 'High' ? 'high' : 'medium', title: `Unassigned: ${label}`, detail: `opened ${Math.round(ageDays(t.created_date))} day(s) ago` });
    if (t.due_date && t.due_date < today) add({ ...base, id: `due-${t.id}`, kind: 'ticket_overdue', severity: 'high', title: `Past due date: ${label}`, detail: `due ${t.due_date}` });
    if (!waiting && ageDays(t.updated_date || t.created_date) > 5) add({ ...base, id: `stale-${t.id}`, kind: 'stale', severity: 'medium', title: `No update for ${Math.round(ageDays(t.updated_date || t.created_date))} days: ${label}`, detail: t.status });
    if (t.status === 'Waiting on Client' && ageDays(t.updated_date) > 7) add({ ...base, id: `chase-${t.id}`, kind: 'chase_client', severity: 'low', title: `Chase client: ${label}`, detail: `waiting ${Math.round(ageDays(t.updated_date))} days` });
    if (t.parts_approval_requested && !t.parts_approval_received && ageDays(t.parts_approval_requested_date) > 3) add({ ...base, id: `parts-${t.id}`, kind: 'parts_approval', severity: 'medium', title: `Parts approval not answered: ${label}`, detail: `asked ${Math.round(ageDays(t.parts_approval_requested_date))} days ago` });
  }

  // ── RMM (live NetLock) ──
  const nl: any = d.nl;
  if (nl.configured && nl.ok) {
    for (const dev of nl.devices) {
      const c = clientByTenant[String(dev.tenantId)];
      const base = { client: c ? cname(c.id) : dev.tenantName, client_id: c?.id, managed: isManaged(c), link: '/rmm', group: 'RMM' };
      const server = /server/i.test(dev.operatingSystem || '');
      const off = ageDays(dev.lastAccess);
      if (!dev.online && server && off > 0.05) add({ ...base, id: `nl-off-${dev.id}`, kind: 'server_offline', severity: 'critical', title: `Server offline: ${dev.deviceName}`, detail: `last seen ${Math.round(off * 24)} h ago` });
      else if (!dev.online && base.managed && off > 3 && off < 60) add({ ...base, id: `nl-off-${dev.id}`, kind: 'device_offline', severity: 'low', title: `Not seen for ${Math.round(off)} days: ${dev.deviceName}`, detail: dev.tenantName });
      if (dev.rebootRequired && ageDays(dev.rebootRequiredSince) > 3) add({ ...base, id: `nl-rb-${dev.id}`, kind: 'reboot', severity: 'medium', title: `Reboot pending ${Math.round(ageDays(dev.rebootRequiredSince))} days: ${dev.deviceName}`, detail: 'updates wait for a restart' });
      if (dev.online && ((dev.cpuUsage ?? 0) > 90 || (dev.ramUsage ?? 0) > 92)) add({ ...base, id: `nl-load-${dev.id}`, kind: 'high_load', severity: 'medium', title: `High load on ${dev.deviceName}`, detail: `CPU ${dev.cpuUsage}% · RAM ${dev.ramUsage}%` });
      if (!dev.authorized) add({ ...base, id: `nl-auth-${dev.id}`, kind: 'unauthorised', severity: 'medium', title: `Device waiting for authorisation: ${dev.deviceName}`, detail: dev.tenantName });
    }
    for (const e of nl.events.filter((x: any) => ['critical', 'high'].includes(x.severity)).slice(0, 15)) {
      const c = clientByTenant[String(e.tenantId)];
      add({ id: `nl-ev-${e.id}`, kind: 'rmm_alert', severity: e.severity === 'critical' ? 'critical' : 'high', title: `${e.deviceName}: ${e.title}`, detail: `${e.tenantName} · ${Math.round(ageDays(e.date) * 24)} h ago`, client: c ? cname(c.id) : e.tenantName, client_id: c?.id, managed: isManaged(c), link: '/rmm', group: 'RMM' });
    }
    const pc = nl.compliance;
    if (pc?.devicesMissingCritical > 0) add({ id: 'nl-patch-crit', kind: 'patching', severity: 'high', title: `${pc.devicesMissingCritical} device(s) missing critical updates`, detail: `patch compliance ${pc.compliancePct}%`, link: '/rmm', group: 'RMM' });
  } else if (nl.configured) {
    add({ id: 'sys-nl', kind: 'system', severity: 'high', title: 'NetLock RMM is not answering', detail: String(nl.error || '').slice(0, 160), link: '/rmm', group: 'System' });
  }
  for (const a of d.alertFired.slice(0, 10)) {
    add({ id: `rule-${a.id}`, kind: 'alert_rule', severity: 'high', title: `${a.rule_name}: ${a.device_name}`, detail: a.message, client: a.tenant_name, link: '/rmm', group: 'RMM' });
  }

  // ── Security & backup ──
  for (const m of d.mb) {
    const n = cname(m.client_id) || m.malwarebytes_site_name;
    if ((m.active_threats || 0) > 0) add({ id: `mb-${m.id}`, kind: 'threat', severity: 'critical', title: `${m.active_threats} active threat(s) at ${n}`, detail: 'ThreatDown', client: n, client_id: m.client_id, managed: true, link: '/rmm', group: 'Security' });
    if (m.last_sync_status && !/ok|success/i.test(m.last_sync_status)) add({ id: `mbs-${m.id}`, kind: 'sync', severity: 'low', title: `ThreatDown sync failing for ${n}`, detail: String(m.last_sync_error || m.last_sync_status).slice(0, 120), client: n, link: '/rmm', group: 'Security' });
  }
  for (const a of d.acronis) {
    const s = String(a.last_backup_status || '');
    if (s && !/ok|success|completed/i.test(s)) {
      const n = cname(a.client_id) || a.acronis_tenant_name;
      add({ id: `acr-${a.id}`, kind: 'backup', severity: 'high', title: `Backup problem at ${n}`, detail: s, client: n, client_id: a.client_id, managed: true, link: '/settings', group: 'Security' });
    }
  }

  // ── Money ──
  // Cancelled and written-off invoices (any spelling) don't count; paid ones owe nothing.
  const live = d.invoices.filter((i: any) => !isVoidInvoice(i));
  const due = (i: any) => invoiceOutstanding(i);
  const unpaid = live.filter((i: any) => !isDraftStatus(i.status) && due(i) > 0.005);
  const overdue = unpaid.filter((i: any) => i.due_date && i.due_date < today);
  for (const i of overdue.filter((x: any) => ageDays(x.due_date) > 30).slice(0, 10)) {
    add({ id: `inv-${i.id}`, kind: 'overdue_invoice', severity: ageDays(i.due_date) > 60 ? 'high' : 'medium', title: `Invoice ${i.invoice_number} ${Math.round(ageDays(i.due_date))} days overdue`, detail: `${gbp(due(i))} outstanding`, client: cname(i.client_id), client_id: i.client_id, link: `/invoices/${i.id}`, group: 'Money' });
  }
  const drafts = live.filter((i: any) => i.status === 'Draft' && ageDays(i.created_date) > 3);
  if (drafts.length) add({ id: 'inv-drafts', kind: 'draft_invoices', severity: 'medium', title: `${drafts.length} draft invoice(s) not sent`, detail: `${gbp(drafts.reduce((s: number, i: any) => s + (i.total || 0), 0))} waiting to be billed`, link: '/invoices', count: drafts.length, group: 'Money' });

  // ── Managed services waiting on us (paid plans to onboard, steps that need a hand) ──
  for (const s of d.services || []) {
    const need = (s.steps || []).filter((st: any) => ['action', 'failed'].includes(st.status) || (st.key === 'install' && st.status === 'waiting' && !(s.deployment_ids || []).length));
    if (!need.length) continue;
    const base = { client: s.client_name || cname(s.client_id), client_id: s.client_id, managed: true, link: `/clients/${s.client_id}`, group: 'Managed services' };
    const fromPayment = ['invoice', 'sale'].includes(s.source_type);
    add({ ...base, id: `svc-${s.id}`, kind: 'service_setup', severity: need.some((st: any) => st.status === 'failed') ? 'high' : 'medium',
      title: `${fromPayment ? 'Ready to onboard' : 'Finish setting up'}: ${s.plan_name}`,
      detail: need.map((st: any) => (st.key === 'install' && st.status === 'waiting' ? 'send the install link or save to USB' : `${st.label}: ${st.detail || st.status}`)).slice(0, 3).join(' · ') });
  }

  // ── Contracts ──
  for (const c of d.contracts) {
    if (['Cancelled', 'Expired', 'Draft'].includes(c.status) || !c.end_date) continue;
    const days = (new Date(c.end_date).getTime() - now) / day;
    const base = { client: cname(c.client_id), client_id: c.client_id, managed: true, link: '/contracts', group: 'Contracts' };
    if (days < 0) add({ ...base, id: `con-${c.id}`, kind: 'contract_expired', severity: 'high', title: `Contract ended ${Math.round(-days)} days ago: ${c.title}`, detail: c.auto_renew ? 'auto-renew: check it renewed' : 'renew or close it' });
    else if (days <= (c.renewal_notice_days || 30)) add({ ...base, id: `con-${c.id}`, kind: 'contract_ending', severity: days <= 7 ? 'high' : 'medium', title: `Contract ends in ${Math.ceil(days)} days: ${c.title}`, detail: c.auto_renew ? 'auto-renews' : 'needs a renewal' });
  }

  // ── CRM & parts ──
  for (const t of d.crm) {
    if (['Completed', 'Cancelled'].includes(t.status) || !t.due_date) continue;
    if (t.snooze_until && t.snooze_until > today) continue;
    if (t.due_date <= today) add({ id: `crm-${t.id}`, kind: 'crm', severity: t.due_date < today ? (t.priority === 'High' ? 'high' : 'medium') : 'low', title: `${t.due_date < today ? 'Overdue' : 'Due today'}: ${t.title}`, detail: t.task_type, client: cname(t.client_id), client_id: t.client_id, link: '/crm', group: 'CRM' });
  }
  for (const p of d.parts) {
    if (['ordered', 'partially_received'].includes(p.status) && ageDays(p.ordered_date || p.created_date) > 7) {
      add({ id: `po-${p.id}`, kind: 'parts', severity: 'medium', title: `Parts order ${p.order_number || ''} not received after ${Math.round(ageDays(p.ordered_date || p.created_date))} days`, detail: p.supplier, link: '/parts-orders', group: 'Parts' });
    }
  }

  // ── System ──
  const setting = (k: string) => d.settings.find((s: any) => s.key === k)?.value;
  if (!env('ANTHROPIC_API_KEY') && !env('OPENAI_API_KEY')) add({ id: 'sys-ai', kind: 'system', severity: 'low', title: 'AI is not set up', detail: 'Add ANTHROPIC_API_KEY to .env for AI task lists and analysis', link: '/settings', group: 'System' });
  if (!env('RESEND_API_KEY')) add({ id: 'sys-mail', kind: 'system', severity: 'high', title: 'Email sending is not set up', detail: 'RESEND_API_KEY is missing from .env', link: '/settings', group: 'System' });
  if (Deno.env.get('SCHEDULER_ENABLED') === 'false') add({ id: 'sys-sched', kind: 'system', severity: 'high', title: 'Scheduled jobs are switched off', detail: 'SCHEDULER_ENABLED=false: reminders and syncs don’t run', group: 'System' });
  const lastSync = setting('rmm_last_sync');
  if (nl.configured && lastSync && ageDays(lastSync) > 0.25) add({ id: 'sys-rmmsync', kind: 'system', severity: 'medium', title: 'RMM sync hasn’t run for a while', detail: `last ran ${Math.round(ageDays(lastSync) * 24)} h ago`, link: '/settings', group: 'System' });

  // Quiet-hours queue: messages that should have gone out, or failed to.
  {
    const overdue = d.queued.filter((m: any) => m.status === 'pending' && new Date(m.send_after).getTime() < now - 15 * 60000);
    const failed = d.queued.filter((m: any) => m.status === 'failed' && new Date(m.updated_date || m.send_after).getTime() > now - 3 * 864e5);
    if (overdue.length) add({ id: 'sys-queue-overdue', kind: 'system', severity: 'high', title: `${overdue.length} queued message(s) not sent`,
      detail: 'Due after quiet hours but still waiting — open Quiet Hours to send them', link: '/settings?tab=quiet_hours', group: 'System' });
    if (failed.length) add({ id: 'sys-queue-failed', kind: 'system', severity: 'high', title: `${failed.length} queued message(s) failed`,
      detail: String(failed[0].error || 'see Quiet Hours').slice(0, 140), link: '/settings?tab=quiet_hours', group: 'System' });
  }

  // Server backups (only on the self-hosted server, where DATA_DIR is set).
  if (Deno.env.get('DATA_DIR')) {
    const bp = backupProblem(d.backup);
    if (bp) add({ id: 'sys-backup', kind: 'system', ...bp, link: '/settings?tab=backups', group: 'System' });
  }

  items.sort((a, b) => (SEV_RANK[a.severity] - SEV_RANK[b.severity]) || (Number(!!b.managed) - Number(!!a.managed)));

  // ── KPIs ──
  const thisMonth = today.slice(0, 7);
  const lastMonthDate = new Date(); lastMonthDate.setDate(1); lastMonthDate.setMonth(lastMonthDate.getMonth() - 1);
  const lastMonth = lastMonthDate.toISOString().slice(0, 7);
  const sumMonth = (m: string) => live.filter((i: any) => i.status !== 'Draft' && monthKey(i.invoice_date) === m).reduce((s: number, i: any) => s + (i.total || 0), 0);
  const resolved30 = d.tickets.filter((t: any) => ['Resolved', 'Closed'].includes(t.status) && t.resolved_date && ageDays(t.resolved_date) <= 30);
  const withSla = resolved30.filter((t: any) => t.sla_due_date);
  const slaMet = withSla.filter((t: any) => new Date(t.resolved_date) <= new Date(t.sla_due_date)).length;
  const perMonth: Record<string, number> = { Monthly: 1, Quarterly: 1 / 3, Annually: 1 / 12 };
  const mrr = d.contracts.filter((c: any) => c.status === 'Active' && perMonth[c.billing_period]).reduce((s: number, c: any) => s + (c.value || 0) * perMonth[c.billing_period], 0);
  const devs = nl.ok ? nl.devices : [];
  const kpis = {
    tickets: {
      open: open.length,
      opened_today: d.tickets.filter((t: any) => String(t.created_date || '').slice(0, 10) === today).length,
      resolved_today: d.tickets.filter((t: any) => String(t.resolved_date || '').slice(0, 10) === today).length,
      unassigned: open.filter((t: any) => !t.assigned_to).length,
      sla_breached: items.filter((i) => i.kind === 'sla_breached').length,
      waiting: open.filter((t: any) => WAITING.includes(t.status)).length,
      avg_open_age_days: open.length ? Math.round(open.reduce((s: number, t: any) => s + ageDays(t.created_date), 0) / open.length * 10) / 10 : 0,
      sla_met_pct_30d: withSla.length ? Math.round((slaMet / withSla.length) * 100) : null,
      resolved_30d: resolved30.length,
    },
    money: {
      outstanding: unpaid.reduce((s: number, i: any) => s + due(i), 0),
      overdue: overdue.reduce((s: number, i: any) => s + due(i), 0),
      overdue_count: overdue.length,
      invoiced_this_month: sumMonth(thisMonth),
      invoiced_last_month: sumMonth(lastMonth),
      draft_count: live.filter((i: any) => i.status === 'Draft').length,
      mrr,
    },
    rmm: nl.ok ? {
      devices: devs.length,
      online: devs.filter((x: any) => x.online).length,
      servers_offline: items.filter((i) => i.kind === 'server_offline').length,
      unread_critical: (nl.summary || []).filter((s: any) => ['critical', 'high'].includes(s.severity)).reduce((a: number, s: any) => a + (s.unread || 0), 0),
      reboot_required: devs.filter((x: any) => x.rebootRequired).length,
      patch_compliance: nl.compliance?.compliancePct ?? null,
    } : null,
    clients: {
      active: d.clients.filter((c: any) => c.status === 'Active' && !c.archived).length,
      managed: d.clients.filter((c: any) => c.client_type === 'Managed Services' && c.status === 'Active').length,
    },
    contracts_ending_30d: items.filter((i) => i.kind === 'contract_ending').length,
  };
  return { items, kpis, netlock: { configured: nl.configured, ok: !!nl.ok, error: nl.ok ? null : nl.error } };
}

function ruleTasks(items: Item[]) {
  const tasks = items.filter((i) => i.kind !== 'system' || i.severity !== 'low').slice(0, 15).map((i) => ({
    type: i.group, priority: i.severity, title: i.title, client: i.client || '', isManaged: !!i.managed,
    link: i.link || null, reason: i.detail || '',
  }));
  const c = items.filter((i) => i.severity === 'critical').length;
  const h = items.filter((i) => i.severity === 'high').length;
  return {
    summary: items.length ? `${items.length} things need attention: ${c} critical, ${h} high.` : 'Nothing urgent today.',
    tasks,
  };
}

async function aiTasks(b: any, items: Item[], kpis: any) {
  const candidates = items.slice(0, 60).map((i, n) => ({ n, group: i.group, severity: i.severity, title: i.title, detail: i.detail, client: i.client, managed: !!i.managed }));
  const prompt = `You are the service desk lead at Netevo, a small UK managed IT services provider. Today is ${new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}.

Turn the list of open issues below into today's prioritised task list for the technician (one person).
Rules:
- Security threats, servers down and SLA breaches first. Managed Services clients before pay-as-you-go, unless the other job is critical.
- Merge items that are the same job (e.g. several alerts on one device) into one task.
- Each task: a short imperative action ("Call X about…", "Reboot…", "Chase invoice…"), not a restatement of the alert.
- At most 12 tasks. Use the item numbers ("n") of the items each task covers in "items".
- Summary: two sentences on the day's workload and the one thing that matters most.

Headline figures: ${JSON.stringify(kpis)}

Open issues:
${JSON.stringify(candidates)}`;
  const res = await b.asServiceRole.integrations.Core.InvokeLLM({
    prompt,
    response_json_schema: {
      type: 'object',
      properties: {
        summary: { type: 'string' },
        tasks: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              priority: { type: 'string', enum: ['critical', 'high', 'medium', 'low'] },
              title: { type: 'string' },
              reason: { type: 'string' },
              items: { type: 'array', items: { type: 'integer' } },
            },
            required: ['priority', 'title', 'reason', 'items'],
          },
        },
      },
      required: ['summary', 'tasks'],
    },
  });
  const tasks = (res?.tasks || []).map((t: any) => {
    const first = items[(t.items || [])[0]];
    return {
      type: first?.group || 'Tickets', priority: t.priority, title: t.title, reason: t.reason,
      client: first?.client || '', isManaged: !!first?.managed, link: first?.link || null, items: t.items?.length || 0,
    };
  });
  if (!tasks.length && items.length) throw new Error('The AI returned no tasks');
  return { summary: res?.summary || '', tasks };
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me().catch(() => null);
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  let body: any = {};
  try { body = await req.json(); } catch { /* empty */ }
  const action = body.action || 'overview';

  try {
    if (action === 'get_tasks') {
      const s = (await base44.asServiceRole.entities.AppSetting.filter({ key: TASKS_KEY }))[0];
      return Response.json({ success: true, ...(s?.value ? JSON.parse(s.value) : {}) });
    }

    const data = await collect(base44);
    const { items, kpis, netlock } = analyse(data);

    if (action === 'overview') {
      return Response.json({ success: true, generated_at: new Date().toISOString(), items, kpis, netlock });
    }

    if (action === 'generate_tasks') {
      let result: any, ai = false, ai_error: string | null = null;
      if (env('ANTHROPIC_API_KEY') || env('OPENAI_API_KEY')) {
        try { result = await aiTasks(base44, items, kpis); ai = true; }
        catch (e) { ai_error = (e as any)?.response?.data?.message || (e as Error).message; console.error('dashboardInsights AI:', ai_error); }
      } else ai_error = 'AI is not set up (ANTHROPIC_API_KEY missing), so the list is ranked by rules.';
      if (!result) result = ruleTasks(items);
      const payload = { tasks: result, generatedAt: new Date().toISOString(), ai, ai_error, by: user.full_name || user.email };
      const s = (await base44.asServiceRole.entities.AppSetting.filter({ key: TASKS_KEY }))[0];
      if (s) await base44.asServiceRole.entities.AppSetting.update(s.id, { value: JSON.stringify(payload) });
      else await base44.asServiceRole.entities.AppSetting.create({ key: TASKS_KEY, value: JSON.stringify(payload), category: 'dashboard' });
      return Response.json({ success: true, ...payload });
    }

    return Response.json({ error: `Unknown action ${action}` }, { status: 400 });
  } catch (e) {
    console.error('dashboardInsights', action, e);
    return Response.json({ success: false, error: (e as Error).message }, { status: 500 });
  }
});

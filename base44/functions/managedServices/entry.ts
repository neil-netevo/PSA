// Managed services: put a client on a service plan and run its setup checklist.
// One way in for new clients, existing clients and (later) paid invoices, so every client on a plan
// is set up the same way. See shared/servicePlans.ts for what a plan contains.
//
// actions: options | plans | list | add | run_step | refresh | activate_billing | attach_deployment
//          | set_payg_mode | end | remove_preview | remove | delete | unplanned | link_existing
//          | legacy_netlock | legacy_netlock_results | legacy_tools | essentials_for_ticket
//          | essentials_policy | monitoring_catalogue | starter_sensors | set_policy
//          | payg_for_ticket | payg_charge | payg_skip | renew | change_plan | cancel_scheduled | daily
//          | threatdown_products (preview / apply the plan's ThreatDown products on the client's site) | device_usage
//          | threatdown_create_site (preview / create the client's OneView site, link it, add the plan's products)
// Entity triggers: Invoice / Sale saved as Paid with a plan product on it → the plan is set up for the client.
//                  Ticket resolved for a pay-as-you-go client → its time is charged (credit) or invoiced.
// Scheduled (daily): renewals coming up are flagged, and ends / plan changes booked for the renewal date happen.
import { fillContract } from '../../shared/contractDoc.ts';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { apiGetAll, apiPost } from '../../shared/netlockApi.ts';
import { ensureTenantForClient } from '../../shared/netlockPsa.ts';
import { createSite, isConfigured as tdConfigured, listSites, nameScore, siteOwners } from '../../shared/threatdownApi.ts';
import { addMonths, hasMonitoring, KIND_LABEL, overallStatus, planOf, renewalDate, STEP_LABEL, stepsFor } from '../../shared/servicePlans.ts';
import { chargeAmount, chargeMinutes, creditLeft, fmtMinutes, nextInvoiceNumber, openCredits, round2, takeCredit } from '../../shared/payg.ts';
import { lineRate, vatFromCompany } from '../../shared/vat.ts';
import { applyProducts, productDiff, siteProducts, TD_PRODUCTS, tdLabel } from '../../shared/threatdownProducts.ts';
import { deviceUsage } from '../../shared/serviceDevices.ts';
import { LEGACY_TOOLS, legacyStandaloneScript } from '../../shared/legacyTools.ts';
import { apiGet } from '../../shared/netlockApi.ts';
import {
  applyEssentialsPolicy, ensureStarterSensors, ESSENTIALS_POLICY, essentialsStatus, monitoringCatalogue,
  removeMonitoringRule, setMonitoringRule, setTenantPolicy, STARTER_LABEL, tenantPolicyRule,
} from '../../shared/netlockPolicies.ts';
import { companyFor } from '../../shared/company.ts';
import { prospectIdSet } from '../../shared/prospects.ts';
import { publicBase } from '../../shared/campaign.ts';

const STAFF = ['admin', 'manager', 'technician', 'sales'];
const MANAGERS = ['admin', 'manager'];
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/London' });
const errText = (e: unknown) => String((e as any)?.message || e).slice(0, 300);

Deno.serve(async (req) => {
  const b = createClientFromRequest(req);
  const caller = await b.auth.me().catch(() => null);
  const sr = b.asServiceRole;
  const db = sr.entities;
  const body = await req.json().catch(() => ({}));
  // Entity triggers (invoice / sale paid) may run with no user: they only re-read the saved record
  // by id and act on what is genuinely there, so they're safe for any caller.
  const isTrigger = ['Invoice', 'Sale', 'Ticket', 'Contract'].includes(body.event?.entity_name);
  if (!isTrigger && (!caller || !STAFF.includes(caller.role))) return Response.json({ error: 'Forbidden' }, { status: 403 });
  const user: any = caller || { email: 'system', role: 'system', full_name: 'Automatic (payment)' };

  const one = async (entity: string, id: string) => (id ? (await db[entity].filter({ id }))[0] : null) || null;
  const loadService = async () => {
    const s = await one('ClientService', body.service_id);
    if (!s) throw new Error('Service not found');
    return s;
  };
  const creditBalance = async (clientId: string) => (await db.ClientCredit.filter({ client_id: clientId }).catch(() => []))
    .filter((c: any) => c.status !== 'Cancelled' && c.status !== 'Refunded')
    .reduce((n: number, c: any) => n + (Number(c.amount) || 0) - (Number(c.amount_used) || 0), 0);


  // Latest old-tools report per PC: from installer runs (install links / USB) and NetLock runs.
  const legacyByHost = async (svc: any) => {
    const deps = (await Promise.all((svc.deployment_ids || []).map((id: string) => one('AgentDeployment', id)))).filter(Boolean);
    const rows: any[] = [];
    for (const d of deps) for (const dev of d.devices || []) if (Array.isArray(dev.legacy) && (d.legacy_mode || 'off') !== 'off') rows.push({ hostname: dev.hostname, at: dev.at, mode: d.legacy_mode, legacy: dev.legacy, source: d.kind === 'usb' ? 'USB' : 'install link' });
    for (const r of svc.legacy_results || []) rows.push(r);
    const latest: Record<string, any> = {};
    for (const r of rows) if (r.hostname && (!latest[r.hostname] || String(r.at) > String(latest[r.hostname].at))) latest[r.hostname] = r;
    return Object.values(latest);
  };
  // The OneView site name for a client: the company, or the person for home clients.
  const tdSiteName = (c: any) => String(c.company_name || `${c.first_name || ''} ${c.last_name || ''}`).replace(/\s+/g, ' ').trim();
  // Sites with a similar name that no other client is linked to (so a new site isn't a duplicate).
  const similarTdSites = async (client: any, sites: any[]) => {
    const used = new Set((await db.Client.list('-created_date', 5000)).filter((c: any) => c.threatdown_site_id && c.id !== client.id).map((c: any) => String(c.threatdown_site_id)));
    return sites.filter((s: any) => !used.has(String(s.id)) && nameScore(s.name, tdSiteName(client)) >= 0.5)
      .sort((a: any, b: any) => nameScore(b.name, tdSiteName(client)) - nameScore(a.name, tdSiteName(client)));
  };
  // ThreatDown site found: does it have the products the plan includes? (Adding them is a button.)
  const tdProductsStep = async (client: any, plan: any, prefix = '') => {
    const name = `Site "${client.threatdown_site_name || client.threatdown_site_id}"`;
    if (!tdConfigured()) return { status: 'done', detail: `${prefix || name} · products not checked (ThreatDown not connected)` };
    const site = await siteProducts(String(client.threatdown_site_id));
    const d = productDiff(plan.threatdown_products, site, plan.threatdown_servers);
    const lead = prefix || name;
    const extra = d.extra.length ? ` · also has ${d.extra.map(tdLabel).join(', ')} (not on this plan)` : '';
    if (d.missing.length || d.servers_missing) {
      const miss = [...d.missing.map(tdLabel), ...(d.servers_missing ? ['cover for servers'] : [])];
      return { status: 'action', detail: `${lead} · missing for this plan: ${miss.join(', ')}${extra}`, td_missing: d.missing };
    }
    return { status: 'done', detail: `${lead} · has ${plan.threatdown_products.filter((x: string) => !(x === 'ep' && plan.threatdown_products.includes('edr'))).map(tdLabel).join(', ')}${plan.threatdown_servers ? ' (incl. servers)' : ''}${extra}`, td_missing: [] };
  };

  // ── One setup step. Returns { status, detail } and may update the service (links to records).
  const runStep = async (svc: any, key: string, client: any, product: any) => {
    const plan = planOf(product);
    const upd: any = {};
    let r: { status: string; detail: string; [extra: string]: any };
    switch (key) {
      case 'client': {
        const changes: any = {};
        if (plan.kind === 'managed' && client.client_type !== 'Managed Services') changes.client_type = 'Managed Services';
        if (client.status !== 'Active') changes.status = 'Active';
        // With a contract, the SLA starts in the monitoring step once the contract is agreed.
        if (plan.sla_policy_id && !plan.contract_template_id && client.sla_policy_id !== plan.sla_policy_id) changes.sla_policy_id = plan.sla_policy_id;
        if (Object.keys(changes).length) { await db.Client.update(client.id, changes); Object.assign(client, changes); }
        const sla = client.sla_policy_id ? (await one('SLAPolicy', client.sla_policy_id))?.name : '';
        const slaNote = sla ? `SLA: ${sla}` : plan.sla_policy_id && plan.contract_template_id ? 'SLA starts when the contract is agreed' : 'no SLA';
        r = { status: 'done', detail: [plan.kind === 'managed' ? 'Managed Services client' : `${client.client_type || 'Client'} (type unchanged)`, slaNote].join(' · ') };
        break;
      }
      case 'netlock': {
        const x = await ensureTenantForClient(b, client, { name: (client.company_name || `${client.first_name || ''} ${client.last_name || ''}`).trim() || undefined, policyName: plan.netlock_policy || undefined });
        client.netlock_tenant_id = String(x.tenant.id);
        let policyNote = 'no policy set on the plan';
        if (plan.netlock_policy) {
          const rule = await tenantPolicyRule(Number(x.tenant.id));
          if (!rule) {
            const set = await setTenantPolicy(x.tenant, plan.netlock_policy).catch((e) => ({ error: errText(e) }));
            policyNote = (set as any).error ? `policy not assigned: ${(set as any).error}` : `policy ${(set as any).to} assigned`;
          } else if (rule.policyName.toLowerCase() === plan.netlock_policy.toLowerCase()) {
            policyNote = `policy ${rule.policyName}`;
          } else if (rule.policyName === ESSENTIALS_POLICY && plan.kind === 'managed') {
            // Upgrade from the free plan: same agent, the paid plan's policy.
            await setTenantPolicy(x.tenant, plan.netlock_policy);
            policyNote = `policy changed from ${ESSENTIALS_POLICY} to ${plan.netlock_policy}`;
          } else {
            policyNote = `keeps its policy ${rule.policyName} (this plan uses ${plan.netlock_policy})`;
          }
        }
        r = { status: 'done', detail: `Tenant "${x.tenant.name}"${x.created ? ' created' : ''}, location ${x.location?.name || '-'} · ${policyNote}` };
        break;
      }
      case 'threatdown': {
        // td_create (show "Create ThreatDown site") is always set, so an old true doesn't linger on the step.
        if (client.threatdown_site_id) { r = { ...(await tdProductsStep(client, plan)), td_create: false }; break; }
        if (!tdConfigured()) { r = { status: 'action', detail: 'ThreatDown is not connected on the server.', td_create: false, td_missing: null }; break; }
        const name = tdSiteName(client).toLowerCase();
        const sites = await listSites();
        const site = name ? sites.find((s: any) => String(s.name || '').trim().toLowerCase() === name) : null;
        if (site) {
          await db.Client.update(client.id, { threatdown_site_id: String(site.id), threatdown_site_name: site.name });
          Object.assign(client, { threatdown_site_id: String(site.id), threatdown_site_name: site.name });
          r = { ...(await tdProductsStep(client, plan, `Matched to site "${site.name}"`)), td_create: false };
        } else {
          const similar = await similarTdSites(client, sites);
          r = { status: 'action', td_create: true, td_missing: null, detail: `No ThreatDown site for this client yet. Create it here${similar.length ? `, or if it's "${similar[0].name}" link that in Settings → Integrations → ThreatDown and press Retry` : ''}.` };
        }
        break;
      }
      case 'install': {
        const deps = (await Promise.all((svc.deployment_ids || []).map((id: string) => one('AgentDeployment', id)))).filter(Boolean);
        const devices = deps.flatMap((d: any) => d.devices || []);
        const ok = devices.filter((d: any) => ['installed', 'already_installed', 'transferred', 'already_ours'].includes(d.netlock) || ['installed', 'already_installed'].includes(d.threatdown));
        if (!ok.length && svc.agents_carried) { r = { status: 'done', detail: 'Agents already on the devices (kept from the previous plan)' }; break; }
        const names = [...new Set(ok.map((d: any) => String(d.hostname || '').toUpperCase()).filter(Boolean))]; // one per PC, not per attempt
        r = ok.length
          ? { status: 'done', detail: `${names.length} device${names.length > 1 ? 's' : ''} installed: ${names.slice(0, 6).join(', ')}` }
          : { status: 'waiting', detail: deps.length ? `Install link ready${devices.length ? `, ${devices.length} attempt${devices.length > 1 ? 's' : ''} so far` : ', nothing installed yet'}` : 'Email the install link or save it to USB.' };
        break;
      }
      case 'legacy': {
        const hosts = await legacyByHost(svc);
        if (!hosts.length) { r = { status: 'waiting', detail: `Checked when the installer runs (${plan.remove_mode === 'remove' ? 'removal' : 'check only'} by default), or use Old tools → Check/Remove via NetLock.` }; break; }
        const left = hosts.flatMap((h: any) => (h.legacy || []).filter((l: any) => l.action !== 'removed').map((l: any) => `${h.hostname}: ${l.name} ${l.action === 'found' ? 'found' : l.action === 'kept' ? `kept (${l.detail})` : `could not be removed${l.detail ? ` (${l.detail})` : ''}`}`));
        const removed = hosts.reduce((n: number, h: any) => n + (h.legacy || []).filter((l: any) => l.action === 'removed').length, 0);
        r = left.length
          ? { status: 'action', detail: `${left.slice(0, 8).join(' · ')}${left.length > 8 ? ` · and ${left.length - 8} more` : ''}` }
          : { status: 'done', detail: `${hosts.length} PC${hosts.length > 1 ? 's' : ''} checked${removed ? `, ${removed} old tool${removed > 1 ? 's' : ''} removed` : ', none found'}` };
        break;
      }
      case 'contract': {
        let c = svc.contract_id ? await one('Contract', svc.contract_id) : null;
        if (!c) {
          const t = await one('ContractTemplate', plan.contract_template_id);
          if (!t) { r = { status: 'action', detail: 'The contract template on this plan no longer exists.' }; break; }
          const fields: any = {
            contract_number: `CON${Date.now().toString().slice(-6)}`, title: `${svc.plan_name} – ${svc.client_name}`, client_id: client.id,
            template_id: t.id, status: 'Draft', start_date: svc.start_date, end_date: svc.renewal_date || null,
            value: Number(svc.unit_price || 0) * Number(svc.quantity || 1), billing_period: plan.frequency === 'None' ? 'Monthly' : plan.frequency,
            description: t.description || '', terms: t.terms || '', notes: '', renewal_notice_days: plan.renewal_notice_days,
            auto_renew: true, contract_period: plan.term_months || null, linked_product_ids: [svc.product_id], line_items: [], tags: ['service-plan'],
          };
          // The agreement text, filled in for this client and plan, ready to check and send for signature.
          if (t.content) {
            const product = await one('Product', svc.product_id);
            fields.content = await fillContract(b, t.content, { client, contract: fields, svc, product });
          }
          c = await db.Contract.create(fields);
          upd.contract_id = c.id;
        }
        r = c.status === 'Active'
          ? { status: 'done', detail: `Contract ${c.contract_number} is active` }
          : { status: 'action', detail: c.status === 'Awaiting Signature'
            ? `Contract ${c.contract_number} has been sent and is waiting for the client's signature.`
            : `Contract ${c.contract_number} is ${c.status}. Check it on Contracts, then send it for signature (or set it to Active).` };
        break;
      }
      case 'monitoring': {
        // Starts once the contract is agreed (or straight away on plans without a contract).
        const contractId = svc.contract_id || upd.contract_id;
        if (plan.contract_template_id) {
          const c = contractId ? await one('Contract', contractId) : null;
          if (c?.status !== 'Active') { r = { status: 'waiting', detail: `Starts when the contract is agreed${c ? ` (${c.contract_number} is ${c.status})` : ''}.` }; break; }
        }
        const parts: string[] = [];
        if (plan.sla_policy_id) {
          if (client.sla_policy_id !== plan.sla_policy_id) { await db.Client.update(client.id, { sla_policy_id: plan.sla_policy_id }); client.sla_policy_id = plan.sla_policy_id; }
          parts.push(`SLA: ${(await one('SLAPolicy', plan.sla_policy_id))?.name || 'set'}`);
        }
        const nS = plan.monitoring_sensor_ids.length, nJ = plan.monitoring_job_ids.length;
        if (plan.netlock && (nS || nJ || svc.monitoring_rule_id)) {
          if (!client.netlock_tenant_id) { r = { status: 'action', detail: 'Set up the NetLock tenant first.' }; break; }
          const tenant = await apiGet(`/v1/tenants/${parseInt(client.netlock_tenant_id)}`);
          upd.monitoring_rule_id = await setMonitoringRule(tenant, svc.plan_name, plan.monitoring_sensor_ids, plan.monitoring_job_ids, svc.monitoring_rule_id);
          upd.monitoring_rule_id = upd.monitoring_rule_id == null ? null : String(upd.monitoring_rule_id);
          parts.unshift(`${nS} sensor${nS !== 1 ? 's' : ''}${nJ ? ` and ${nJ} scheduled job${nJ !== 1 ? 's' : ''}` : ''} on NetLock tenant "${tenant.name}"`);
        }
        r = { status: 'done', detail: parts.join(' · ') || 'Nothing to add' };
        break;
      }
      case 'billing': {
        let s = svc.recurring_schedule_id ? await one('RecurringSchedule', svc.recurring_schedule_id) : null;
        if (!s) {
          s = await db.RecurringSchedule.create({
            name: `${svc.plan_name} – ${svc.client_name}`, client_id: client.id, contract_id: svc.contract_id || upd.contract_id || null,
            reference_entity_type: 'ClientService', reference_entity_id: svc.id,
            line_items: [{
              qty: Number(svc.quantity || 1), price: Number(svc.unit_price || 0), vat_rate: Number(product.vat_rate ?? 20), cost_price: Number(product.cost_price || 0),
              product_id: product.id, description: product.name, product_type: product.product_type || 'Service', short_description: product.short_description || '',
            }],
            frequency: plan.frequency, interval: 1, start_date: svc.billing_start_date || svc.start_date, next_run_date: svc.billing_start_date || svc.start_date, advance_days: 7,
            keep_prices_updated: true, is_active: false, send_notification: true, payment_terms: client.payment_terms || undefined,
          });
          upd.recurring_schedule_id = s.id;
        }
        r = s.is_active
          ? { status: 'done', detail: `${plan.frequency} billing on, next invoice ${s.next_run_date || '-'}` }
          : { status: 'action', detail: `Billing schedule made but switched off: ${s.line_items?.[0]?.qty || 1} × £${Number(s.line_items?.[0]?.price || 0).toFixed(2)} ${plan.frequency.toLowerCase()} from ${s.next_run_date}. Check it, then switch it on.` };
        break;
      }
      case 'status_email': {
        const [sub] = await db.StatusReportSubscription.filter({ client_id: client.id }).catch(() => []);
        if (sub?.enabled !== false && sub) { r = { status: 'done', detail: `To ${(sub.recipients || []).join(', ') || 'nobody yet'}` }; break; }
        if (!caller) {
          // Set up from a payment: becoming a managed client turns it on through the Client trigger.
          await new Promise((res) => setTimeout(res, 3000));
          const [again] = await db.StatusReportSubscription.filter({ client_id: client.id }).catch(() => []);
          r = again?.enabled !== false && again ? { status: 'done', detail: `To ${(again.recipients || []).join(', ') || 'nobody yet'}` } : { status: 'action', detail: 'Not on yet: press Retry.' };
          break;
        }
        const x = await b.functions.invoke('serviceStatus', { action: 'enable_for_client', client_id: client.id }).catch((e: any) => ({ data: { error: errText(e) } }));
        r = x?.data?.error ? { status: 'action', detail: x.data.error } : { status: 'done', detail: 'Turned on' };
        break;
      }
      case 'monthly_report':
        r = client.client_type === 'Managed Services' && client.status === 'Active'
          ? { status: 'done', detail: 'Included in the monthly managed reports' }
          : { status: 'action', detail: 'Only active Managed Services clients get the monthly report.' };
        break;
      case 'payg': {
        const bal = await creditBalance(client.id);
        const mode = svc.payg_mode || plan.payg_default_mode;
        const low = mode === 'prepaid' && bal < lowCreditLine(plan, product);
        r = { status: 'done', detail: `${mode === 'prepaid' ? 'Prepaid credit' : 'Pay after each job'} · £${plan.payg_rate.toFixed(2)}/hour in ${plan.payg_block_minutes}-minute blocks · credit £${bal.toFixed(2)}${low ? ' (low)' : ''}` };
        break;
      }
      default:
        r = { status: 'skipped', detail: '' };
    }
    return { r, upd };
  };

  // Run (or re-check) steps and save the result. `only` limits it to one step.
  const runSteps = async (svc: any, only?: string) => {
    const [client, product] = await Promise.all([one('Client', svc.client_id), one('Product', svc.product_id)]);
    if (!client) throw new Error('The client no longer exists');
    if (!product) throw new Error('The plan product no longer exists');
    const steps = [...(svc.steps || [])];
    // Plans that gained old-tool removal after this service was set up get the step too.
    const pl = planOf(product);
    if (svc.status !== 'ended' && pl.remove_tools.length && (pl.netlock || pl.threatdown) && !steps.some((x: any) => x.key === 'legacy')) {
      const at = steps.findIndex((x: any) => x.key === 'install');
      const existing = svc.source_type === 'existing' || svc.status === 'active';
      steps.splice(at < 0 ? steps.length : at + 1, 0, existing
        ? { key: 'legacy', label: STEP_LABEL.legacy, status: 'skipped', detail: 'Not checked: client was set up before. Use Old tools to check through NetLock.' }
        : { key: 'legacy', label: STEP_LABEL.legacy, status: 'pending', detail: '' });
    }
    // Plans that gained a monitoring pack after this service was set up get the step too.
    if (svc.status !== 'ended' && hasMonitoring(pl) && !steps.some((x: any) => x.key === 'monitoring')) {
      const at = Math.max(steps.findIndex((x: any) => x.key === 'contract'), steps.findIndex((x: any) => x.key === 'legacy'), steps.findIndex((x: any) => x.key === 'install'));
      const existing = svc.source_type === 'existing' || svc.status === 'active';
      steps.splice(at < 0 ? steps.length : at + 1, 0, existing
        ? { key: 'monitoring', label: STEP_LABEL.monitoring, status: 'skipped', detail: "Not applied: this client was set up before. Press Apply to add the plan's monitoring." }
        : { key: 'monitoring', label: STEP_LABEL.monitoring, status: 'pending', detail: '' });
    }
    let upd: any = {};
    for (let i = 0; i < steps.length; i++) {
      const st = steps[i];
      if (only && st.key !== only) continue;
      const hasLegacyData = (svc.legacy_results || []).length || (svc.legacy_runs || []).length || (svc.deployment_ids || []).length;
      if (!only && ['done', 'skipped'].includes(st.status) && !(['install', 'contract', 'billing', 'threatdown'].includes(st.key) || (st.key === 'legacy' && hasLegacyData))) continue;
      try {
        const x = await runStep({ ...svc, ...upd }, st.key, client, product);
        upd = { ...upd, ...x.upd };
        steps[i] = { ...st, ...x.r, at: new Date().toISOString() };
      } catch (e) {
        steps[i] = { ...st, status: 'failed', detail: errText(e), at: new Date().toISOString() };
      }
    }
    const status = overallStatus(steps, svc.status);
    return await db.ClientService.update(svc.id, { ...upd, steps, status });
  };


  // A new service for a client on a plan. Throws if they already have that plan.
  const createService = async (client: any, product: any, o: any = {}) => {
    if (!product?.service_plan?.enabled) throw new Error('That product is not set up as a service plan');
    const plan = planOf(product);
    const existing = (await db.ClientService.filter({ client_id: client.id, product_id: product.id })).find((s: any) => s.status !== 'ended');
    if (existing) throw new Error(`${client.company_name || 'This client'} already has ${product.name}.`);
    const qty = plan.per === 'client' ? 1 : Math.max(1, Math.round(Number(o.quantity) || 1));
    if (plan.max_devices && plan.per === 'device' && qty > plan.max_devices) throw new Error(`${product.name} covers at most ${plan.max_devices} device${plan.max_devices === 1 ? '' : 's'}.`);
    const price = o.unit_price != null && o.unit_price !== '' ? Number(o.unit_price) : Number(product.sell_price || 0);
    const start = /^\d{4}-\d{2}-\d{2}$/.test(String(o.start_date || '')) ? o.start_date : today();
    return await db.ClientService.create({
      client_id: client.id, client_name: client.company_name || `${client.first_name || ''} ${client.last_name || ''}`.trim(),
      product_id: product.id, plan_name: product.name, kind: plan.kind, status: 'setting_up', quantity: qty, unit_price: price,
      billing_frequency: plan.frequency, start_date: start, billing_start_date: o.billing_start_date || null,
      renewal_date: renewalDate(plan, start), renewal_notice_days: plan.renewal_notice_days,
      payg_mode: plan.kind === 'payg' ? (o.payg_mode === 'pay_after' ? 'pay_after' : o.payg_mode === 'prepaid' ? 'prepaid' : plan.payg_default_mode) : null,
      steps: stepsFor(plan, price), deployment_ids: [], source_type: o.source_type || 'manual', source_id: o.source_id || '',
      notes: String(o.notes || ''), created_by_email: user.email,
    });
  };

  // Tell admins and managers (and whoever took the payment) that a paid plan is ready to onboard.
  const notifyStaff = async (title: string, message: string, link: string, also?: string) => {
    const staff = (await db.User.list('-created_date', 200).catch(() => [])).filter((u: any) => !u.disabled && ['admin', 'manager'].includes(u.role)).map((u: any) => u.email);
    for (const email of [...new Set([...staff, also].filter(Boolean))]) {
      await db.Notification.create({ user_email: email, type: 'info', is_read: false, title, message, link, entity_type: 'ClientService' }).catch(() => {});
    }
  };

  // Invoice or till sale paid with plan products on it → set those plans up for the client.
  const onboardFromPayment = async (kind: 'Invoice' | 'Sale', rec: any) => {
    const ref = kind === 'Invoice' ? (rec.invoice_number ? `invoice ${rec.invoice_number}` : 'an invoice') : (rec.sale_number ? `sale ${rec.sale_number}` : 'a till sale');
    if (rec.status !== 'Paid') return { skipped: 'not paid' };
    if (kind === 'Invoice' && (rec.is_recurring || rec.recurring_schedule_id)) return { skipped: 'renewal invoice' };
    if (kind === 'Sale' && rec.invoice_id) return { skipped: 'handled by its invoice' };
    if (!rec.client_id) return { skipped: 'no client' };
    const client = await one('Client', rec.client_id);
    if (!client || client.is_walk_in) return { skipped: 'walk-in or missing client' };
    const lines = (rec.items || []).filter((li: any) => li?.product_id);
    if (!lines.length) return { skipped: 'no products' };
    const done = (await db.ClientService.filter({ source_id: rec.id }).catch(() => [])).map((x: any) => x.product_id);
    const out: any[] = [];
    for (const li of lines) {
      if (done.includes(li.product_id)) continue;
      const product = await one('Product', li.product_id);
      if (!product?.service_plan?.enabled) continue;
      const plan = planOf(product);
      const live = (await db.ClientService.filter({ client_id: client.id, product_id: product.id })).find((x: any) => x.status !== 'ended');
      if (live) { out.push({ product: product.name, skipped: 'client already has it' }); continue; }
      // The paid invoice covers the first period, so recurring billing starts one period later.
      const paidOn = String(rec.invoice_date || rec.created_date || today()).slice(0, 10);
      const next = new Date(`${paidOn}T12:00:00Z`);
      if (plan.frequency === 'Monthly') next.setUTCMonth(next.getUTCMonth() + 1);
      if (plan.frequency === 'Annually') next.setUTCFullYear(next.getUTCFullYear() + 1);
      try {
        const svc = await createService(client, product, {
          quantity: li.quantity ?? li.qty ?? 1, start_date: paidOn, billing_start_date: plan.frequency === 'None' ? null : next.toISOString().slice(0, 10),
          source_type: kind.toLowerCase(), source_id: rec.id, notes: `Set up automatically when ${ref} was paid.`,
        });
        const ran = await runSteps(svc);
        await notifyStaff(`Ready to onboard: ${ran.client_name}`, `${product.name} was paid for on ${ref}. The background setup has run; send the install link or save it to USB.`, `/clients/${client.id}`, rec.created_by || rec.served_by);
        out.push({ product: product.name, service_id: ran.id, status: ran.status });
      } catch (e) { out.push({ product: product.name, error: errText(e) }); }
    }
    return { ref, services: out };
  };

  // ── Pay-as-you-go ────────────────────────────────────────────────────────────────────────
  const RESOLVED = ['Resolved', 'Closed', 'Completed', 'Collected'];
  // Credit (inc VAT) below which a prepaid client is warned: the plan's low-credit time at its rate.
  function lowCreditLine(plan: any, product: any) {
    const net = chargeAmount(plan.payg_low_credit_minutes, plan.payg_rate);
    const r = product?.taxable === false ? 0 : Number(product?.vat_rate ?? 20) || 0;
    return round2(net * (1 + r / 100));
  }
  const ticketMinutes = (t: any) => Math.max(Number(t.time_spent_minutes) || 0,
    Math.ceil((t.custom_fields?.timer_sessions || []).reduce((n: number, x: any) => n + (Number(x.duration_seconds) || 0), 0) / 60));
  const paygFor = async (clientId: string) => {
    if (!clientId) return null;
    const live = (await db.ClientService.filter({ client_id: clientId }).catch(() => [])).filter((x: any) => x.kind === 'payg' && x.status !== 'ended');
    for (const svc of live) { const product = await one('Product', svc.product_id); if (product) return { svc, product, plan: planOf(product) }; }
    return null;
  };
  const ticketInvoices = async (ticketId: string) => (await db.Invoice.filter({ ticket_id: ticketId }).catch(() => [])).filter((i: any) => !['Cancelled', 'Write-off'].includes(i.status));
  // What the ticket would cost, for the ticket card.
  const paygQuote = async (ticket: any, ctx: any, minutesOverride?: number) => {
    const minutes = minutesOverride != null ? Math.max(0, Math.round(minutesOverride)) : ticketMinutes(ticket);
    const charged = chargeMinutes(minutes, ctx.plan.payg_block_minutes, ctx.plan.payg_min_minutes);
    const net = chargeAmount(charged, ctx.plan.payg_rate);
    const date = today();
    const vat = vatFromCompany(await companyFor(b, { invoice_date: date }), { invoice_date: date });
    const rate = lineRate(ctx.product.taxable === false ? 0 : ctx.product.vat_rate, vat);
    const vatAmt = round2(net * rate / 100);
    const credits = await openCredits(db, ticket.client_id);
    return { minutes, charged, net, vat_rate: rate, vat: vatAmt, total: round2(net + vatAmt), date, credits, credit: creditLeft(credits),
      mode: ctx.svc.payg_mode || ctx.plan.payg_default_mode, low_line: lowCreditLine(ctx.plan, ctx.product) };
  };
  // Charge a resolved ticket: an invoice for the time, paid from credit on prepaid accounts
  // (as far as the credit goes), or left as a draft to check and send on pay-after accounts.
  const chargeTicket = async (ticket: any, by: string, minutesOverride?: number) => {
    if (ticket.custom_fields?.payg_charge) throw new Error('This ticket has already been dealt with for pay-as-you-go.');
    const prior = (await ticketInvoices(ticket.id)).find((i: any) => (i.tags || []).includes('payg'));
    if (prior) throw new Error(`This ticket was already charged on ${prior.invoice_number}.`);
    const ctx = await paygFor(ticket.client_id);
    if (!ctx) throw new Error('This client is not on a pay-as-you-go plan.');
    const q = await paygQuote(ticket, ctx, minutesOverride);
    if (!q.charged) throw new Error('No time is recorded on this ticket.');
    if (q.net <= 0) throw new Error(`The plan "${ctx.svc.plan_name}" has no hourly rate set.`);
    const client = await one('Client', ticket.client_id);
    const ref = ticket.ticket_number ? `#${ticket.ticket_number}` : '';
    const inv = await db.Invoice.create({
      invoice_number: await nextInvoiceNumber(db), client_id: ticket.client_id, status: 'Draft', invoice_date: q.date, due_date: q.date,
      items: [{ description: `Remote support ${ref}: ${ticket.title || ''}`.trim() + ` (${fmtMinutes(q.charged)} at £${ctx.plan.payg_rate.toFixed(2)}/hour)`,
        quantity: 1, unit_price: q.net, cost_price: 0, product_id: '', vat_rate: q.vat_rate, total: q.net }],
      subtotal: q.net, vat_amount: q.vat, total: q.total, amount_paid: 0, payments: [], payment_terms: client?.payment_terms || 'Immediate',
      source_type: 'Ticket', source_id: ticket.id, ticket_id: ticket.id, tags: ['payg'],
      notes: `Pay-as-you-go: ${fmtMinutes(q.minutes)} recorded, charged as ${fmtMinutes(q.charged)} (${ctx.plan.payg_block_minutes}-minute blocks, ${ctx.plan.payg_min_minutes}-minute minimum).`,
    });
    let fromCredit = 0;
    if (q.mode === 'prepaid' && q.credit > 0) {
      fromCredit = await takeCredit(db, q.credits, Math.min(q.credit, q.total));
      if (fromCredit > 0) {
        const status = fromCredit >= q.total - 0.004 ? 'Paid' : 'Partial';
        await db.Invoice.update(inv.id, { amount_paid: fromCredit, status,
          payments: [{ id: `pay_${Date.now()}_cr`, payment_type: 'Credit', amount: fromCredit, payment_date: q.date, reference: `Pay-as-you-go credit, ticket ${ref}`.trim() }] });
        inv.status = status; inv.amount_paid = fromCredit;
      }
    }
    const left = round2(q.credit - fromCredit);
    const charge = { invoice_id: inv.id, invoice_number: inv.invoice_number, minutes: q.minutes, charged_minutes: q.charged, net: q.net, total: q.total,
      from_credit: fromCredit, owed: round2(q.total - fromCredit), mode: q.mode, credit_left: left, at: new Date().toISOString(), by };
    const [fresh] = await db.Ticket.filter({ id: ticket.id });
    await db.Ticket.update(ticket.id, { custom_fields: { ...(fresh?.custom_fields || ticket.custom_fields || {}), payg_charge: charge } });
    // Tell staff what needs doing: an invoice to send, or credit running out.
    const name = ctx.svc.client_name || client?.company_name || 'Client';
    const link = `/invoices/${inv.id}`;
    if (q.mode === 'pay_after') {
      await notifyStaff(`Pay-as-you-go invoice to send: ${name}`, `Ticket ${ref}: ${fmtMinutes(q.charged)}, £${q.total.toFixed(2)}. Invoice ${inv.invoice_number} is a draft: check it and send it.`, link);
    } else if (charge.owed > 0) {
      await notifyStaff(`Out of credit: ${name}`, `Ticket ${ref} cost £${q.total.toFixed(2)} but only £${fromCredit.toFixed(2)} credit was left. Invoice ${inv.invoice_number} has £${charge.owed.toFixed(2)} to pay: send it, or take a top-up.`, link);
    } else if (left < q.low_line && q.credit >= q.low_line) {
      await notifyStaff(`Credit running low: ${name}`, `£${left.toFixed(2)} pay-as-you-go credit left after ticket ${ref} (about ${fmtMinutes(Math.floor(left / (1 + q.vat_rate / 100) / (ctx.plan.payg_rate || 1) * 60))} of support). Ask them to top up.`, `/clients/${ticket.client_id}`);
    }
    return { charge, invoice: { ...inv } };
  };
  const onTicketResolved = async (t: any) => {
    if (!RESOLVED.includes(t.status) || !t.client_id) return { skipped: 'not resolved' };
    if (t.custom_fields?.payg_charge) return { skipped: 'already dealt with' };
    const ctx = await paygFor(t.client_id);
    if (!ctx) return { skipped: 'not pay-as-you-go' };
    if ((await ticketInvoices(t.id)).length) return { skipped: 'ticket already has an invoice' };
    const ref = t.ticket_number ? `#${t.ticket_number}` : '';
    if (!ticketMinutes(t)) {
      await notifyStaff(`No time on pay-as-you-go ticket ${ref}`, `${ctx.svc.client_name} is pay-as-you-go but ticket ${ref} was closed with no time recorded, so nothing was charged. Add the time and press "Charge now" on the ticket, or mark it "No charge".`, `/tickets/${t.id}`);
      return { skipped: 'no time recorded' };
    }
    try { return await chargeTicket(t, 'Automatic (ticket resolved)'); }
    catch (e) {
      await notifyStaff(`Pay-as-you-go charge failed: ticket ${ref}`, errText(e), `/tickets/${t.id}`);
      return { error: errText(e) };
    }
  };

  // ── Renewals ─────────────────────────────────────────────────────────────────────────────
  const addNote = (svc: any, line: string) => [svc.notes, line].filter(Boolean).join('\n');
  const endService = async (svc: any, reason: string) => {
    if (svc.recurring_schedule_id) await db.RecurringSchedule.update(svc.recurring_schedule_id, { is_active: false }).catch(() => {});
    for (const id of svc.deployment_ids || []) await db.AgentDeployment.update(id, { revoked: true }).catch(() => {});
    if (svc.monitoring_rule_id) await removeMonitoringRule(svc.monitoring_rule_id).catch(() => {});
    return await db.ClientService.update(svc.id, { status: 'ended', monitoring_rule_id: null, end_at_renewal: false, change_at_renewal: null, ended_at: new Date().toISOString(), notes: addNote(svc, reason ? `Ended ${today()}: ${reason}` : `Ended ${today()}`) });
  };
  // The billing line for the plan on a schedule: price, quantity and product brought up to date.
  const setScheduleLine = async (schedId: string, product: any, qty: number, price: number, extra: any = {}) => {
    const s = await one('RecurringSchedule', schedId);
    if (!s) return;
    const lines = [...(s.line_items || [])];
    let i = lines.findIndex((l: any) => l.product_id === product.id);
    if (i < 0) i = lines.findIndex((l: any) => l.product_id === extra.old_product_id);
    if (i < 0) i = 0;
    lines[i] = { ...(lines[i] || {}), qty, price, product_id: product.id, description: product.name, vat_rate: Number(product.vat_rate ?? lines[i]?.vat_rate ?? 20),
      cost_price: Number(product.cost_price || 0), product_type: product.product_type || 'Service', short_description: product.short_description || '' };
    const { old_product_id: _o, ...rest } = extra;
    await db.RecurringSchedule.update(schedId, { line_items: lines, ...rest });
  };
  const renewService = async (svc: any, o: any = {}) => {
    const product = await one('Product', svc.product_id);
    const plan = planOf(product);
    const months = Math.max(1, Math.round(Number(o.months) || plan.term_months || 12));
    const from = svc.renewal_date || today();
    const next = addMonths(from, months);
    const qty = o.quantity != null && o.quantity !== '' ? Math.max(1, Math.round(Number(o.quantity))) : Number(svc.quantity || 1);
    const price = o.unit_price != null && o.unit_price !== '' ? Number(o.unit_price) : Number(svc.unit_price || 0);
    if (plan.max_devices && plan.per === 'device' && qty > plan.max_devices) throw new Error(`${svc.plan_name} covers at most ${plan.max_devices} device${plan.max_devices === 1 ? '' : 's'}.`);
    const changed = qty !== Number(svc.quantity || 1) || price !== Number(svc.unit_price || 0);
    if (changed && svc.recurring_schedule_id && product) await setScheduleLine(svc.recurring_schedule_id, product, qty, price);
    if (svc.contract_id) {
      const c = await one('Contract', svc.contract_id);
      if (c && c.status !== 'Cancelled') await db.Contract.update(c.id, { end_date: next, status: c.status === 'Draft' ? 'Draft' : 'Active', value: price * qty, notes: [c.notes, `Renewed ${today()} until ${next}`].filter(Boolean).join('\n') });
    }
    const steps = svc.steps || [];
    return await db.ClientService.update(svc.id, {
      renewal_date: next, quantity: qty, unit_price: price, status: overallStatus(steps, 'active'),
      end_at_renewal: false, change_at_renewal: null, renewal_notified_for: null,
      notes: addNote(svc, `Renewed ${today()} for ${months} month${months > 1 ? 's' : ''}, until ${next}${changed ? ` at ${qty} × £${price.toFixed(2)}` : ''}${o.by ? ` (${o.by})` : ''}`),
    });
  };
  // Move a client from one plan to another, keeping agents, install links, billing schedule
  // (re-priced) and, when both plans use the same template, the contract.
  const changePlan = async (old: any, product: any, o: any = {}) => {
    if (old.status === 'ended') throw new Error('That service has already ended.');
    if (old.product_id === product.id) throw new Error('That is the plan they are already on. Use Renew to change the price or quantity.');
    const client = await one('Client', old.client_id);
    if (!client) throw new Error('The client no longer exists');
    const oldPlan = planOf(await one('Product', old.product_id));
    const plan = planOf(product);
    const start = /^\d{4}-\d{2}-\d{2}$/.test(String(o.start_date || '')) ? o.start_date : today();
    const svc = await createService(client, product, {
      quantity: o.quantity ?? old.quantity, unit_price: o.unit_price, start_date: start, payg_mode: old.payg_mode || undefined,
      source_type: 'change', source_id: old.id, notes: `Changed from ${old.plan_name} on ${today()}${o.by ? ` by ${o.by}` : ''}.`,
    });
    // Changing mid-term keeps the renewal date the client already has (co-terming).
    const keepRenewal = old.renewal_date && old.renewal_date > start && svc.renewal_date;
    const carry: any = { ...(keepRenewal ? { renewal_date: old.renewal_date } : {}), deployment_ids: old.deployment_ids || [], agents_carried: (!plan.netlock || oldPlan.netlock) && (!plan.threatdown || oldPlan.threatdown), replaces_id: old.id };
    // Old-tools results belong to the devices, not the plan.
    if (old.legacy_results?.length) carry.legacy_results = old.legacy_results;
    if (old.legacy_runs?.length) carry.legacy_runs = old.legacy_runs;
    const oldLegacy = (old.steps || []).find((x: any) => x.key === 'legacy');
    if (oldLegacy && ['done', 'skipped'].includes(oldLegacy.status)) carry.steps = (svc.steps || []).map((x: any) => (x.key === 'legacy' ? { ...oldLegacy } : x));
    if (old.recurring_schedule_id) {
      if (plan.frequency !== 'None' && Number(svc.unit_price) > 0) {
        await setScheduleLine(old.recurring_schedule_id, product, Number(svc.quantity || 1), Number(svc.unit_price || 0),
          { old_product_id: old.product_id, frequency: plan.frequency, name: `${product.name} – ${svc.client_name}`, reference_entity_type: 'ClientService', reference_entity_id: svc.id });
        carry.recurring_schedule_id = old.recurring_schedule_id;
      } else await db.RecurringSchedule.update(old.recurring_schedule_id, { is_active: false }).catch(() => {});
    }
    if (old.contract_id) {
      const c = await one('Contract', old.contract_id);
      if (c && plan.contract_template_id && c.template_id === plan.contract_template_id && c.status !== 'Cancelled') {
        await db.Contract.update(c.id, { title: `${product.name} – ${svc.client_name}`, value: Number(svc.unit_price || 0) * Number(svc.quantity || 1), linked_product_ids: [product.id],
          end_date: (keepRenewal ? old.renewal_date : svc.renewal_date) || c.end_date || null, notes: [c.notes, `Plan changed to ${product.name} on ${today()}`].filter(Boolean).join('\n') });
        carry.contract_id = c.id;
      }
    }
    await db.ClientService.update(svc.id, carry);
    if (old.monitoring_rule_id) await removeMonitoringRule(old.monitoring_rule_id).catch(() => {});
    await db.ClientService.update(old.id, { status: 'ended', ended_at: new Date().toISOString(), monitoring_rule_id: null, end_at_renewal: false, change_at_renewal: null, replaced_by_id: svc.id,
      notes: addNote(old, `Changed to ${product.name} on ${today()}${o.by ? ` by ${o.by}` : ''}`) });
    // The NetLock tenant moves to the new plan's policy (agents pick it up; no reinstall).
    if (plan.netlock && plan.netlock_policy && client.netlock_tenant_id) {
      const tenant = await apiGet(`/v1/tenants/${parseInt(client.netlock_tenant_id)}`).catch(() => null);
      if (tenant) await setTenantPolicy(tenant, plan.netlock_policy).catch(() => {});
    }
    return await runSteps({ ...svc, ...carry });
  };
  // Daily: flag renewals coming up, and carry out ends / changes booked for the renewal date.
  const dailyRenewals = async () => {
    const t = today();
    const all = (await db.ClientService.list('-created_date', 1000)).filter((s: any) => s.status !== 'ended' && s.renewal_date);
    // No renewal alerts for prospects (a plan set up ahead of winning them).
    const prospects = await prospectIdSet(db, all.map((s: any) => s.client_id));
    const live = all.filter((s: any) => !prospects.has(s.client_id));
    const out: any[] = [];
    const newlyDue: string[] = [];
    for (const svc of live) {
      try {
        if (svc.renewal_date <= t && svc.end_at_renewal) {
          await endService(svc, 'not renewed (ended on its renewal date)');
          out.push({ id: svc.id, done: 'ended' });
          await notifyStaff(`Service ended: ${svc.client_name}`, `${svc.plan_name} ended on its renewal date as booked. Billing and install links are off; agents are still on the devices.`, `/clients/${svc.client_id}`);
          continue;
        }
        if (svc.renewal_date <= t && svc.change_at_renewal?.product_id) {
          const product = await one('Product', svc.change_at_renewal.product_id);
          if (!product) throw new Error('The plan it was changing to no longer exists');
          const ns = await changePlan(svc, product, { ...svc.change_at_renewal, start_date: svc.renewal_date, by: svc.change_at_renewal.by });
          out.push({ id: svc.id, done: 'changed', to: ns.id });
          await notifyStaff(`Plan changed: ${svc.client_name}`, `${svc.plan_name} → ${product.name} on its renewal date, as booked. Check the new plan's steps.`, `/clients/${svc.client_id}`);
          continue;
        }
        if (svc.end_at_renewal || svc.change_at_renewal?.product_id) continue;
        const days = Math.ceil((new Date(`${svc.renewal_date}T12:00:00Z`).getTime() - new Date(`${t}T12:00:00Z`).getTime()) / 86400000);
        if (days <= Number(svc.renewal_notice_days ?? 30)) {
          const upd: any = {};
          if (svc.status === 'active') upd.status = 'renewal_due';
          if (svc.renewal_notified_for !== svc.renewal_date) { upd.renewal_notified_for = svc.renewal_date; newlyDue.push(`${svc.client_name}: ${svc.plan_name} ${days < 0 ? `was due ${-days} day${days === -1 ? '' : 's'} ago` : days === 0 ? 'is due today' : `in ${days} day${days === 1 ? '' : 's'}`} (${svc.renewal_date})`); }
          if (Object.keys(upd).length) { await db.ClientService.update(svc.id, upd); out.push({ id: svc.id, flagged: true }); }
        }
      } catch (e) { out.push({ id: svc.id, error: errText(e) }); }
    }
    if (newlyDue.length) await notifyStaff(`Renewal${newlyDue.length > 1 ? 's' : ''} coming up (${newlyDue.length})`, `${newlyDue.join('\n')}\n\nRenew, change or end them on Managed Services → Renewals.`, '/managed-services');
    return { checked: live.length, results: out };
  };

  try {
    if (isTrigger) {
      // A contract signed (or set to Active by hand): bring its service's waiting steps up to date
      // (monitoring pack, SLA), instead of waiting for someone to open the client.
      if (body.event.entity_name === 'Contract') {
        if (body.event.type !== 'update' || !(body.changed_fields || []).includes('status')) return Response.json({ ok: true, ignored: 'no status change' });
        const c = await one('Contract', body.event.entity_id);
        if (c?.status !== 'Active') return Response.json({ ok: true, ignored: 'not active' });
        const svcs = (await db.ClientService.filter({ contract_id: c.id }).catch(() => [])).filter((s: any) => !['ended', 'cancelled'].includes(s.status));
        for (const s of svcs) await runSteps(s).catch(() => {});
        return Response.json({ ok: true, services: svcs.length });
      }
      if (body.event.entity_name === 'Ticket') {
        if (body.event.type !== 'update' || !(body.changed_fields || []).includes('status')) return Response.json({ ok: true, ignored: 'no status change' });
        const t = await one('Ticket', body.event.entity_id);
        if (!t) return Response.json({ ok: true, ignored: 'record gone' });
        return Response.json({ ok: true, result: await onTicketResolved(t) });
      }
      if (body.event.type === 'delete') return Response.json({ ok: true, ignored: 'delete' });
      const changed: string[] = body.changed_fields || [];
      if (body.event.type === 'update' && !changed.includes('status') && !changed.includes('items')) return Response.json({ ok: true, ignored: 'no status change' });
      const rec = await one(body.event.entity_name, body.event.entity_id);
      if (!rec) return Response.json({ ok: true, ignored: 'record gone' });
      return Response.json({ ok: true, result: await onboardFromPayment(body.event.entity_name, rec) });
    }

    // Everything the plan editor needs to offer.
    if (body.action === 'options') {
      const [policies, slas, templates] = await Promise.all([
        apiGetAll('/v1/policies').then((p: any[]) => p.map((x) => x.name)).catch(() => []),
        db.SLAPolicy.list('name', 100).catch(() => []),
        db.ContractTemplate.list('name', 100).catch(() => []),
      ]);
      return Response.json({
        netlock_policies: policies, threatdown: tdConfigured(), kinds: KIND_LABEL, threatdown_products: TD_PRODUCTS,
        sla_policies: slas.map((s: any) => ({ id: s.id, name: s.name })),
        contract_templates: templates.filter((t: any) => t.is_active !== false).map((t: any) => ({ id: t.id, name: t.name })),
      });
    }

    if (body.action === 'plans') {
      const all = await db.Product.list('name', 5000);
      return Response.json({
        plans: all.filter((p: any) => p.service_plan?.enabled && p.is_active !== false && !p.disabled)
          .map((p: any) => ({ id: p.id, name: p.name, price: Number(p.sell_price || 0), plan: planOf(p) })),
      });
    }

    if (body.action === 'list') {
      const q: any = body.client_id ? { client_id: body.client_id } : {};
      let list = await db.ClientService.filter(q, '-created_date', 500);
      if (!body.include_ended) list = list.filter((s: any) => s.status !== 'ended');
      // Bring waiting steps up to date (installs reported, contracts signed, billing switched on).
      if (body.refresh) {
        list = await Promise.all(list.map((s: any) => (['setting_up', 'awaiting_install'].includes(s.status) ? runSteps(s).catch(() => s) : s)));
      }
      // On a client's page, show how many devices each plan is on (and its limit).
      if (body.client_id) list = await Promise.all(list.map(async (s: any) => (s.status === 'ended' ? s : { ...s, device_usage: await deviceUsage(db, s).catch(() => null) })));
      const balances: Record<string, number> = {};
      for (const s of list) if (s.kind === 'payg' && balances[s.client_id] === undefined) balances[s.client_id] = await creditBalance(s.client_id);
      return Response.json({ services: list.map((s: any) => ({ ...s, credit_balance: balances[s.client_id] })) });
    }

    if (body.action === 'add') {
      const client = await one('Client', body.client_id);
      const product = await one('Product', body.product_id);
      if (!client) throw new Error('Client not found');
      const svc = await createService(client, product, {
        quantity: body.quantity, unit_price: body.unit_price, start_date: body.start_date, payg_mode: body.payg_mode,
        source_type: body.source_type || 'manual', source_id: body.source_id || '', notes: body.notes,
      });
      return Response.json({ service: await runSteps(svc) });
    }

    // Ticket → "Install Netevo Essentials": make sure the client has a plan with the NetLock agent
    // (Essentials, unless they already have something that includes it). The page then makes the link.
    if (body.action === 'essentials_for_ticket') {
      const [ticket] = await db.Ticket.filter({ id: body.ticket_id });
      if (!ticket) throw new Error('Ticket not found');
      if (!ticket.client_id) throw new Error('Link this ticket to a client first.');
      const client = await one('Client', ticket.client_id);
      if (!client) throw new Error('Client not found');
      const live = (await db.ClientService.filter({ client_id: client.id })).filter((x: any) => x.status !== 'ended');
      for (const x of live) {
        const pr = await one('Product', x.product_id);
        if (pr && planOf(pr).netlock) {
          if (!ticket.install_essentials) await db.Ticket.update(ticket.id, { install_essentials: true });
          return Response.json({ service: x, plan: planOf(pr), existing: true });
        }
      }
      const products = await db.Product.list('name', 5000);
      const ess = products.find((p: any) => p.service_plan?.enabled && p.service_plan?.kind === 'essentials' && p.is_active !== false && !p.disabled);
      if (!ess) throw new Error('No Netevo Essentials plan is set up. Tick "This is a service plan" on the Essentials product.');
      const svc = await createService(client, ess, { source_type: 'ticket', source_id: ticket.id, notes: `Added from ticket ${ticket.ticket_number || ''}`.trim() });
      await db.Ticket.update(ticket.id, { install_essentials: true });
      return Response.json({ service: await runSteps(svc), plan: planOf(ess), existing: false });
    }

    if (body.action === 'run_step') {
      const svc = await loadService();
      return Response.json({ service: await runSteps(svc, body.step || undefined) });
    }

    if (body.action === 'refresh') return Response.json({ service: await runSteps(await loadService()) });

    if (body.action === 'activate_billing') {
      if (!MANAGERS.includes(user.role)) return Response.json({ error: 'Only admins and managers can switch billing on' }, { status: 403 });
      const svc = await loadService();
      if (!svc.recurring_schedule_id) throw new Error('This service has no billing schedule yet');
      await db.RecurringSchedule.update(svc.recurring_schedule_id, { is_active: true });
      return Response.json({ service: await runSteps(svc, 'billing') });
    }

    // The client page made an install link (email or USB) through agentDeploy; remember it.
    if (body.action === 'attach_deployment') {
      const svc = await loadService();
      const dep = await one('AgentDeployment', body.deployment_id);
      if (!dep || dep.client_id !== svc.client_id) throw new Error('Install link not found for this client');
      const ids = [...new Set([...(svc.deployment_ids || []), dep.id])];
      await db.ClientService.update(svc.id, { deployment_ids: ids });
      return Response.json({ service: await runSteps({ ...svc, deployment_ids: ids }, 'install') });
    }

    if (body.action === 'set_payg_mode') {
      const svc = await loadService();
      await db.ClientService.update(svc.id, { payg_mode: body.payg_mode === 'pay_after' ? 'pay_after' : 'prepaid' });
      return Response.json({ service: await runSteps({ ...svc, payg_mode: body.payg_mode }, 'payg') });
    }

    // Stops billing and install links. Agents stay on the devices (removing them is a separate job).
    if (body.action === 'end') {
      if (!MANAGERS.includes(user.role)) return Response.json({ error: 'Only admins and managers can end a service' }, { status: 403 });
      const svc = await loadService();
      if (body.at_renewal) {
        if (!svc.renewal_date) throw new Error('This service has no renewal date. End it now instead.');
        const s = await db.ClientService.update(svc.id, { end_at_renewal: true, change_at_renewal: null, status: svc.status === 'renewal_due' ? overallStatus(svc.steps || [], 'active') : svc.status,
          notes: addNote(svc, `Booked to end on ${svc.renewal_date} (${user.full_name || user.email})${body.reason ? `: ${body.reason}` : ''}`) });
        return Response.json({ service: s });
      }
      return Response.json({ service: await endService(svc, body.reason || '') });
    }

    if (body.action === 'device_usage') return Response.json({ usage: await deviceUsage(db, await loadService()) });

    // Put the plan's ThreatDown products on the client's OneView site. preview → what would be added.
    if (body.action === 'threatdown_products') {
      if (!MANAGERS.includes(user.role)) return Response.json({ error: 'Only admins and managers can change ThreatDown subscriptions' }, { status: 403 });
      const svc = await loadService();
      const [client, product] = await Promise.all([one('Client', svc.client_id), one('Product', svc.product_id)]);
      if (!client?.threatdown_site_id) throw new Error('Link the client to a ThreatDown site first.');
      const plan = planOf(product);
      if (!plan.threatdown) throw new Error('This plan does not include ThreatDown.');
      const seats = plan.per === 'device' ? Number(svc.quantity || 1) : 1;
      if (body.preview) {
        const x = await applyProducts(String(client.threatdown_site_id), plan.threatdown_products, seats, plan.threatdown_servers, true);
        const site = await siteProducts(String(client.threatdown_site_id));
        const d = productDiff(plan.threatdown_products, site, plan.threatdown_servers);
        return Response.json({ site: client.threatdown_site_name, has: site.have.map(tdLabel), adds: d.missing.map(tdLabel), servers: d.servers_missing, seats, changes: x.plan });
      }
      const x: any = await applyProducts(String(client.threatdown_site_id), plan.threatdown_products, seats, plan.threatdown_servers);
      const added = (x.after || []).filter((id: string) => !x.before.includes(id)).map(tdLabel);
      await db.AuditLog.create({ action: 'update', entity_type: 'ClientService', entity_id: svc.id, changed_by: user.email, changed_at: new Date().toISOString(),
        summary: `ThreatDown site ${client.threatdown_site_name || client.threatdown_site_id}: added ${added.join(', ') || 'nothing new'} for ${svc.plan_name}` }).catch(() => {});
      return Response.json({ added, service: await runSteps(svc, 'threatdown') });
    }

    // Create the client's OneView site, link it, and put the plan's products on it. preview → what would happen.
    if (body.action === 'threatdown_create_site') {
      if (!MANAGERS.includes(user.role)) return Response.json({ error: 'Only admins and managers can create ThreatDown sites' }, { status: 403 });
      if (!tdConfigured()) throw new Error('ThreatDown is not connected on the server.');
      const svc = await loadService();
      const [client, product] = await Promise.all([one('Client', svc.client_id), one('Product', svc.product_id)]);
      if (!client) throw new Error('Client not found');
      const plan = planOf(product);
      if (!plan.threatdown) throw new Error('This plan does not include ThreatDown.');
      if (client.threatdown_site_id) throw new Error(`This client is already linked to ThreatDown site "${client.threatdown_site_name || client.threatdown_site_id}".`);
      const name = tdSiteName(client);
      if (!name) throw new Error('Give the client a name first.');
      const email = String(client.email || '').trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Add the client's email address first: ThreatDown needs a contact for the site.");
      const words = name.split(' ');
      const firstname = String(client.first_name || '').trim() || words[0];
      const lastname = String(client.last_name || '').trim() || words.slice(1).join(' ') || words[0];
      const sites = await listSites();
      const owners = siteOwners(sites);
      if (!owners.length) throw new Error('No site owner found. Set THREATDOWN_SITE_OWNER in .env to your OneView login email.');
      const exact = sites.find((s: any) => String(s.name || '').trim().toLowerCase() === name.toLowerCase());
      if (exact) throw new Error(`A ThreatDown site called "${exact.name}" already exists. Press Retry on the ThreatDown step to link it.`);
      const seats = plan.per === 'device' ? Number(svc.quantity || 1) : 1;
      const products = plan.threatdown_products.filter((x: string) => !(x === 'ep' && plan.threatdown_products.includes('edr'))).map(tdLabel);
      if (body.preview) {
        const similar = await similarTdSites(client, sites);
        return Response.json({ name, contact: `${firstname} ${lastname}`, email, owners, seats, products, servers: plan.threatdown_servers, similar: similar.slice(0, 3).map((s: any) => s.name) });
      }
      const site = await createSite({ company_name: name, firstname, lastname, email, account_owner: owners });
      await db.Client.update(client.id, { threatdown_site_id: site.id, threatdown_site_name: site.name || name });
      let added: string[] = [], productError = '';
      if (plan.threatdown_products.length) {
        try {
          const x: any = await applyProducts(site.id, plan.threatdown_products, seats, plan.threatdown_servers);
          added = (x.after || []).filter((id: string) => !x.before.includes(id)).map(tdLabel);
        } catch (e) { productError = (e as Error).message; }
      }
      await db.AuditLog.create({ action: 'create', entity_type: 'ClientService', entity_id: svc.id, changed_by: user.email, changed_at: new Date().toISOString(),
        summary: `ThreatDown site "${site.name || name}" created for ${svc.plan_name}${added.length ? `; added ${added.join(', ')}` : ''}${productError ? `; products not added: ${productError}` : ''}` }).catch(() => {});
      return Response.json({ site: site.name || name, added, product_error: productError, service: await runSteps(svc, 'threatdown') });
    }

    // ── Renewals panel
    if (body.action === 'renew') {
      if (!MANAGERS.includes(user.role)) return Response.json({ error: 'Only admins and managers can renew a service' }, { status: 403 });
      const svc = await loadService();
      if (svc.status === 'ended') throw new Error('That service has ended. Add the plan again instead.');
      return Response.json({ service: await renewService(svc, { months: body.months, quantity: body.quantity, unit_price: body.unit_price, by: user.full_name || user.email }) });
    }

    if (body.action === 'change_plan') {
      if (!MANAGERS.includes(user.role)) return Response.json({ error: 'Only admins and managers can change a plan' }, { status: 403 });
      const svc = await loadService();
      const product = await one('Product', body.product_id);
      if (!product?.service_plan?.enabled) throw new Error('Choose a plan to change to');
      if (product.id === svc.product_id) throw new Error('That is the plan they are already on. Use Renew to change the price or quantity.');
      const by = user.full_name || user.email;
      if (body.when === 'renewal') {
        if (!svc.renewal_date) throw new Error('This service has no renewal date. Change it now instead.');
        const live = (await db.ClientService.filter({ client_id: svc.client_id, product_id: product.id })).find((x: any) => x.status !== 'ended');
        if (live) throw new Error(`${svc.client_name} already has ${product.name}.`);
        const s = await db.ClientService.update(svc.id, {
          change_at_renewal: { product_id: product.id, plan_name: product.name, quantity: body.quantity ?? svc.quantity, unit_price: body.unit_price ?? '', by, at: new Date().toISOString() },
          end_at_renewal: false, status: svc.status === 'renewal_due' ? overallStatus(svc.steps || [], 'active') : svc.status,
          notes: addNote(svc, `Booked to change to ${product.name} on ${svc.renewal_date} (${by})`),
        });
        return Response.json({ service: s });
      }
      return Response.json({ service: await changePlan(svc, product, { quantity: body.quantity, unit_price: body.unit_price, by }) });
    }

    if (body.action === 'cancel_scheduled') {
      if (!MANAGERS.includes(user.role)) return Response.json({ error: 'Only admins and managers can do this' }, { status: 403 });
      const svc = await loadService();
      const what = svc.end_at_renewal ? 'end' : svc.change_at_renewal?.plan_name ? `change to ${svc.change_at_renewal.plan_name}` : '';
      const s = await db.ClientService.update(svc.id, { end_at_renewal: false, change_at_renewal: null, renewal_notified_for: null, notes: what ? addNote(svc, `Booked ${what} cancelled ${today()} (${user.full_name || user.email})`) : svc.notes });
      return Response.json({ service: s });
    }

    if (body.action === 'daily') {
      if (!MANAGERS.includes(user.role)) return Response.json({ error: 'Forbidden' }, { status: 403 });
      return Response.json({ ok: true, ...(await dailyRenewals()) });
    }

    // ── Pay-as-you-go on a ticket
    if (body.action === 'payg_for_ticket') {
      const [t] = await db.Ticket.filter({ id: body.ticket_id });
      if (!t) throw new Error('Ticket not found');
      const ctx = await paygFor(t.client_id);
      if (!ctx) return Response.json({ payg: null });
      const q = await paygQuote(t, ctx);
      const { credits: _c, ...quote } = q;
      const invoices = (await ticketInvoices(t.id)).map((i: any) => ({ id: i.id, invoice_number: i.invoice_number, status: i.status, total: i.total }));
      return Response.json({ payg: { service_id: ctx.svc.id, plan_name: ctx.svc.plan_name, rate: ctx.plan.payg_rate, block: ctx.plan.payg_block_minutes, min: ctx.plan.payg_min_minutes,
        ...quote, low: q.mode === 'prepaid' && q.credit < q.low_line, short: q.mode === 'prepaid' && q.credit < q.total, charge: t.custom_fields?.payg_charge || null, invoices, resolved: RESOLVED.includes(t.status) } });
    }

    if (body.action === 'payg_charge') {
      const [t] = await db.Ticket.filter({ id: body.ticket_id });
      if (!t) throw new Error('Ticket not found');
      const mins = body.minutes != null && body.minutes !== '' ? Number(body.minutes) : undefined;
      return Response.json(await chargeTicket(t, user.full_name || user.email, mins));
    }

    if (body.action === 'payg_skip') {
      const [t] = await db.Ticket.filter({ id: body.ticket_id });
      if (!t) throw new Error('Ticket not found');
      const cur = t.custom_fields?.payg_charge;
      if (body.undo) {
        if (cur?.invoice_id) throw new Error('This ticket was charged. Cancel or credit the invoice instead.');
        const { payg_charge: _x, ...rest } = t.custom_fields || {};
        await db.Ticket.update(t.id, { custom_fields: rest });
        return Response.json({ charge: null });
      }
      if (cur) throw new Error('This ticket has already been dealt with for pay-as-you-go.');
      const charge = { none: true, reason: String(body.reason || '').slice(0, 300), by: user.full_name || user.email, at: new Date().toISOString() };
      await db.Ticket.update(t.id, { custom_fields: { ...(t.custom_fields || {}), payg_charge: charge } });
      return Response.json({ charge });
    }

    // ── Old tools on PCs that already have NetLock: run the check/removal script through NetLock.
    if (body.action === 'legacy_tools') return Response.json({ tools: LEGACY_TOOLS.map((t) => ({ id: t.id, label: t.label, kind: t.kind, note: t.note || '', default_on: !!t.defaultOn })) });

    if (body.action === 'legacy_netlock') {
      const svc = await loadService();
      const mode = body.mode === 'remove' ? 'remove' : 'check';
      if (mode === 'remove' && !MANAGERS.includes(user.role) && user.role !== 'technician') return Response.json({ error: 'Forbidden' }, { status: 403 });
      if (mode === 'remove' && body.authorised !== true) throw new Error("Confirm the client has authorised removing their previous provider's tools.");
      const ids = (Array.isArray(body.tools) ? body.tools : []).filter((id: string) => LEGACY_TOOLS.some((t) => t.id === id));
      if (!ids.length) throw new Error('Choose at least one tool to look for.');
      const client = await one('Client', svc.client_id);
      const tenantId = Number(client?.netlock_tenant_id) || 0;
      if (!tenantId) throw new Error('This client has no NetLock tenant yet.');
      const devices = (await apiGetAll(`/v1/devices?tenantId=${tenantId}`)).filter((d: any) => d.tenantId === tenantId && String(d.platform).toLowerCase() === 'windows');
      const online = devices.filter((d: any) => d.online);
      if (!online.length) throw new Error(`None of this client's ${devices.length} Windows PC${devices.length === 1 ? ' is' : 's are'} online in NetLock right now.`);
      const res: any = await apiPost('/v1/devices/bulk/actions/run-command', undefined, {
        ids: online.map((d: any) => d.id).slice(0, 500), command: legacyStandaloneScript(ids, mode), language: 'powershell', timeoutMinutes: 30,
      });
      const actions = (res?.results || []).map((x: any) => ({ device_id: x.deviceId, name: online.find((d: any) => d.id === x.deviceId)?.deviceName || String(x.deviceId), action_id: x.actionId || null, status: x.status, detail: x.detail || '' }));
      const run = { at: new Date().toISOString(), mode, tools: ids, by: user.email, offline: devices.length - online.length, actions,
        ...(mode === 'remove' ? { authorised_by: user.email, authorised_at: new Date().toISOString() } : {}) };
      const s2 = await db.ClientService.update(svc.id, { legacy_runs: [...(svc.legacy_runs || []), run].slice(-20) });
      return Response.json({ service: s2, run });
    }

    // Collect the output of NetLock runs that haven't reported yet, then update the step.
    if (body.action === 'legacy_netlock_results') {
      let svc = await loadService();
      const runs = [...(svc.legacy_runs || [])];
      const results = [...(svc.legacy_results || [])];
      let pending = 0;
      for (const run of runs.slice(-3)) {
        for (const a of run.actions || []) {
          if (!a.action_id || a.collected) continue;
          const x: any = await apiGet(`/v1/device-actions/${a.action_id}`).catch(() => null);
          const out = String(x?.output || x?.result || '');
          const m = out.match(/NETEVO_LEGACY_RESULT:(\{.*\})/);
          if (m) {
            try {
              const j = JSON.parse(m[1]);
              results.push({ hostname: j.hostname || a.name, at: x.updatedAt || new Date().toISOString(), mode: j.mode, legacy: Array.isArray(j.legacy) ? j.legacy : (j.legacy ? [j.legacy] : []), source: 'NetLock' });
              a.collected = true; a.status = 'completed';
            } catch { a.status = 'bad output'; a.collected = true; }
          } else if (x && ['failed', 'error', 'expired', 'timeout'].includes(String(x.status).toLowerCase())) {
            a.status = String(x.status); a.collected = true; a.detail = out.slice(0, 200);
          } else { a.status = x?.status || a.status; pending++; }
        }
      }
      svc = await db.ClientService.update(svc.id, { legacy_runs: runs, legacy_results: results.slice(-200) });
      return Response.json({ service: await runSteps(svc, 'legacy'), pending });
    }

    // ── Remove a service from a client: what can be undone, then do the chosen parts.
    const removalFacts = async (svc: any) => {
      const [client, product, schedule, contract, others, sub] = await Promise.all([
        one('Client', svc.client_id), one('Product', svc.product_id),
        svc.recurring_schedule_id ? one('RecurringSchedule', svc.recurring_schedule_id) : null,
        svc.contract_id ? one('Contract', svc.contract_id) : null,
        db.ClientService.filter({ client_id: svc.client_id }).then((l: any[]) => l.filter((x) => x.id !== svc.id && x.status !== 'ended')),
        db.StatusReportSubscription.filter({ client_id: svc.client_id }).then((l: any[]) => l[0] || null).catch(() => null),
      ]);
      const plan = planOf(product || {});
      const otherManaged = others.filter((x: any) => x.kind === 'managed');
      const otherNetlock = await Promise.all(others.map((x: any) => one('Product', x.product_id))).then((ps) => ps.some((p) => p && planOf(p).netlock));
      const tenantId = Number(client?.netlock_tenant_id) || 0;
      const devices = tenantId && plan.netlock ? (await apiGetAll(`/v1/devices?tenantId=${tenantId}`).catch(() => [])).filter((d: any) => d.tenantId === tenantId) : [];
      return { client, plan, schedule, contract, others, otherManaged, otherNetlock, sub, devices };
    };

    if (body.action === 'remove_preview') {
      const svc = await loadService();
      const f = await removalFacts(svc);
      return Response.json({
        billing: f.schedule ? { name: f.schedule.name, active: !!f.schedule.is_active } : null,
        contract: f.contract ? { number: f.contract.contract_number, status: f.contract.status } : null,
        links: (svc.deployment_ids || []).length,
        other_services: f.others.map((x: any) => x.plan_name),
        status_email: f.sub && f.sub.enabled !== false && !f.otherManaged.length && svc.kind === 'managed',
        client_type: svc.kind === 'managed' && !f.otherManaged.length && f.client?.client_type === 'Managed Services',
        netlock_devices: f.otherNetlock ? [] : f.devices.map((d: any) => ({ id: d.id, name: d.deviceName, online: !!d.online })),
        netlock_shared: f.otherNetlock,
        threatdown: f.plan.threatdown && !!f.client?.threatdown_site_id,
        can_delete: !(svc.steps || []).some((st: any) => st.key === 'install' && st.status === 'done') && !f.schedule?.is_active && svc.source_type !== 'existing',
      });
    }

    if (body.action === 'remove') {
      if (!MANAGERS.includes(user.role)) return Response.json({ error: 'Only admins and managers can remove a service' }, { status: 403 });
      const svc = await loadService();
      const o = body.options || {};
      if (o.uninstall_netlock && user.role !== 'admin') return Response.json({ error: 'Only admins can uninstall agents' }, { status: 403 });
      const f = await removalFacts(svc);
      const done: string[] = [];
      const todo: string[] = [];
      if (o.billing !== false && f.schedule?.is_active) { await db.RecurringSchedule.update(f.schedule.id, { is_active: false }); done.push(`Billing stopped (${f.schedule.name})`); }
      if (o.contract !== false && f.contract && !['Cancelled', 'Expired'].includes(f.contract.status)) {
        await db.Contract.update(f.contract.id, { status: 'Cancelled', notes: [f.contract.notes, `Cancelled ${today()}: ${body.reason || 'service removed'}`].filter(Boolean).join('\n') });
        done.push(`Contract ${f.contract.contract_number} cancelled`);
      }
      let revoked = 0;
      for (const id of svc.deployment_ids || []) { await db.AgentDeployment.update(id, { revoked: true }).catch(() => {}); revoked++; }
      if (revoked) done.push(`${revoked} install link${revoked > 1 ? 's' : ''} switched off`);
      if (svc.monitoring_rule_id) {
        try { await removeMonitoringRule(svc.monitoring_rule_id); done.push("Plan's NetLock sensors and jobs taken off"); }
        catch (e) { todo.push(`Remove the rule "PSA monitoring – ${svc.client_name}" in NetLock (${errText(e)})`); }
      }
      if (o.status_email !== false && svc.kind === 'managed' && !f.otherManaged.length && f.sub && f.sub.enabled !== false) {
        await db.StatusReportSubscription.update(f.sub.id, { enabled: false, last_result: `Paused: ${svc.plan_name} removed` });
        done.push('Daily status email paused');
      }
      if (o.client_type !== false && svc.kind === 'managed' && !f.otherManaged.length && f.client?.client_type === 'Managed Services') {
        await db.Client.update(f.client.id, { client_type: 'Break/Fix', ...(o.clear_sla !== false ? { sla_policy_id: null } : {}) });
        done.push('Client changed to Break/Fix (no monthly report or SLA)');
      }
      if (o.uninstall_netlock && !f.otherNetlock && f.devices.length) {
        const ids = f.devices.map((d: any) => d.id).slice(0, 500);
        try {
          await apiPost('/v1/devices/bulk/actions/uninstall-agent', undefined, { ids }, { idempotencyKey: `remove-${svc.id}` });
          done.push(`NetLock agent uninstall queued on ${ids.length} device${ids.length > 1 ? 's' : ''} (offline ones uninstall when they next connect)`);
        } catch (e) { todo.push(`NetLock uninstall failed: ${errText(e)}`); }
      } else if (f.plan.netlock && f.devices.length && !f.otherNetlock) {
        todo.push(`NetLock agent left on ${f.devices.length} device${f.devices.length > 1 ? 's' : ''}`);
      }
      if (f.plan.threatdown && f.client?.threatdown_site_id) todo.push(`Uninstall ThreatDown in OneView (site ${f.client.threatdown_site_name || f.client.threatdown_site_id}) and release the licences`);
      const note = [svc.notes, `Removed ${today()} by ${user.full_name || user.email}${body.reason ? `: ${body.reason}` : ''}`, ...done.map((d) => `✓ ${d}`), ...todo.map((t) => `• To do: ${t}`)].filter(Boolean).join('\n');
      const s = await db.ClientService.update(svc.id, { status: 'ended', ended_at: new Date().toISOString(), notes: note, monitoring_rule_id: null });
      return Response.json({ service: s, done, todo });
    }

    // Added by mistake: delete the service and the drafts it made (never anything that went live).
    if (body.action === 'delete') {
      if (!MANAGERS.includes(user.role)) return Response.json({ error: 'Only admins and managers can delete a service' }, { status: 403 });
      const svc = await loadService();
      const f = await removalFacts(svc);
      if ((svc.steps || []).some((st: any) => st.key === 'install' && st.status === 'done') || f.schedule?.is_active || svc.source_type === 'existing') {
        throw new Error('This service has gone live (installed, billed or recorded from before), so remove it instead of deleting it.');
      }
      if (f.schedule) {
        const invoices = await db.Invoice.filter({ recurring_schedule_id: f.schedule.id }).catch(() => []);
        if (invoices.length) await db.RecurringSchedule.update(f.schedule.id, { is_active: false });
        else await db.RecurringSchedule.delete(f.schedule.id);
      }
      if (f.contract?.status === 'Draft') await db.Contract.delete(f.contract.id);
      for (const id of svc.deployment_ids || []) await db.AgentDeployment.update(id, { revoked: true }).catch(() => {});
      if (svc.monitoring_rule_id) await removeMonitoringRule(svc.monitoring_rule_id).catch(() => {});
      await db.ClientService.delete(svc.id);
      return Response.json({ deleted: true });
    }

    // ── NetLock policy and monitoring pack for the plan screens.
    if (body.action === 'essentials_policy') {
      if (!body.apply) return Response.json(await essentialsStatus());
      if (!MANAGERS.includes(user.role)) return Response.json({ error: 'Only admins and managers can change NetLock policies' }, { status: 403 });
      const co = await companyFor(b);
      const base = publicBase() || 'https://portal.netevo.co.uk';
      return Response.json(await applyEssentialsPolicy({
        name: co.company_trading_name || co.company_name || 'Netevo', phone: co.company_phone || '', email: co.company_support_email || '',
        website: co.website_url || '', portal: `${base}/portal`,
      }));
    }

    if (body.action === 'monitoring_catalogue') return Response.json({ ...(await monitoringCatalogue()), starter_label: STARTER_LABEL });

    if (body.action === 'starter_sensors') {
      if (!MANAGERS.includes(user.role)) return Response.json({ error: 'Only admins and managers can add NetLock sensors' }, { status: 403 });
      return Response.json(await ensureStarterSensors());
    }

    // The tenant keeps a different policy from the plan's: switch it to the plan's on request.
    if (body.action === 'set_policy') {
      if (!MANAGERS.includes(user.role)) return Response.json({ error: 'Only admins and managers can change a NetLock policy' }, { status: 403 });
      const svc = await loadService();
      const [client, product] = await Promise.all([one('Client', svc.client_id), one('Product', svc.product_id)]);
      const plan = planOf(product);
      if (!plan.netlock_policy) throw new Error('This plan has no NetLock policy set');
      if (!client?.netlock_tenant_id) throw new Error('This client has no NetLock tenant yet');
      const tenant = await apiGet(`/v1/tenants/${parseInt(client.netlock_tenant_id)}`);
      await setTenantPolicy(tenant, plan.netlock_policy);
      return Response.json({ service: await runSteps(svc, 'netlock') });
    }

    // Managed clients with no plan recorded yet, and what they're billed for, for the tidy-up screen.
    if (body.action === 'unplanned') {
      const [clients, services, schedules] = await Promise.all([
        db.Client.filter({ client_type: 'Managed Services' }, 'company_name', 1000),
        db.ClientService.list('-created_date', 2000),
        db.RecurringSchedule.filter({ is_active: true }, '-created_date', 2000),
      ]);
      const covered = new Set(services.filter((s: any) => s.status !== 'ended').map((s: any) => s.client_id));
      return Response.json({
        clients: clients.filter((c: any) => !c.archived && !covered.has(c.id)).map((c: any) => ({
          id: c.id, name: c.company_name || `${c.first_name || ''} ${c.last_name || ''}`.trim(), status: c.status,
          netlock: !!c.netlock_tenant_id, threatdown: !!c.threatdown_site_id,
          schedules: schedules.filter((s: any) => s.client_id === c.id).map((s: any) => ({
            id: s.id, name: s.name, frequency: s.frequency, next_run_date: s.next_run_date,
            items: (s.line_items || []).map((li: any) => ({ product_id: li.product_id, description: li.description, qty: li.qty, price: li.price })),
          })),
        })),
      });
    }

    // Record a plan a client already has, without changing anything in NetLock, ThreatDown or billing.
    if (body.action === 'link_existing') {
      const client = await one('Client', body.client_id);
      const product = await one('Product', body.product_id);
      if (!client || !product) throw new Error('Client or plan not found');
      const plan = planOf(product);
      const sched = body.recurring_schedule_id ? await one('RecurringSchedule', body.recurring_schedule_id) : null;
      const line = sched?.line_items?.find((li: any) => li.product_id === product.id) || sched?.line_items?.[0];
      const start = /^\d{4}-\d{2}-\d{2}$/.test(String(body.start_date || '')) ? body.start_date : (sched?.start_date || today());
      // Renewal: the schedule's next invoice is the natural renewal point for annual plans.
      const renew = sched?.frequency === 'Annually' && sched.next_run_date ? sched.next_run_date : renewalDate(plan, start);
      const steps = stepsFor(plan, Number(line?.price ?? product.sell_price ?? 0)).map((s) => ({
        ...s, status: ['legacy', 'monitoring'].includes(s.key) ? 'skipped' : 'done',
        detail: s.key === 'legacy' ? 'Not checked: client was set up before. Use Old tools to check through NetLock.'
          : s.key === 'monitoring' ? "Not applied: this client was set up before. Press Apply to add the plan's monitoring."
          : s.key === 'billing' && sched ? `Existing schedule: ${sched.name}` : 'Already in place before plans were recorded', at: new Date().toISOString(),
      }));
      const svc = await db.ClientService.create({
        client_id: client.id, client_name: client.company_name || `${client.first_name || ''} ${client.last_name || ''}`.trim(),
        product_id: product.id, plan_name: product.name, kind: plan.kind, status: 'active',
        quantity: Number(line?.qty || body.quantity || 1), unit_price: Number(line?.price ?? product.sell_price ?? 0),
        billing_frequency: sched?.frequency === 'Annually' ? 'Annually' : sched?.frequency === 'Monthly' ? 'Monthly' : plan.frequency,
        start_date: start, renewal_date: renew, renewal_notice_days: plan.renewal_notice_days,
        recurring_schedule_id: sched?.id || null, contract_id: client.contract_id || null, deployment_ids: [],
        payg_mode: plan.kind === 'payg' ? plan.payg_default_mode : null, steps, source_type: 'existing', created_by_email: user.email,
      });
      return Response.json({ service: svc });
    }

    return Response.json({ error: 'Unknown action' }, { status: 400 });
  } catch (e) {
    return Response.json({ error: errText(e) }, { status: 500 });
  }
});
